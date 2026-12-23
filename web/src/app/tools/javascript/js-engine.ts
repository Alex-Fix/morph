import { EvalFlags, JSException, QuickJS } from 'quickjs-wasi';
import type { ExtensionDescriptor, JSValueHandle } from 'quickjs-wasi';
import { dataFileName } from '../../core/sandbox/sandbox-files';
import { DataFile, OutputEvent, PhaseEvent, Stream, utf8Length } from '../../core/sandbox/sandbox-model';
import { OutputBatcher } from '../../core/sandbox/sandbox-output';
import { StdinFeeder } from '../../core/sandbox/stdin';
import { clip, isEngineTrap, isImportError, isMemoryError, isStackOverflow, moduleErrorIsReal, trimStack } from './js-errors';
import { JsRunJob } from './js-job';
import { ERR, JsError, LIMITS, RunResult, WrittenFile } from './js-model';
import { MAIN_FILE, PRELUDE_FILE, preludeSource, WRITE_REFUSED } from './js-prelude';
import { isArrayBuffer } from '../../core/sandbox/sandbox-protocol';
import { TimerQueue } from './js-timers';

/** Sends a worker event to the page. */
export type Emit = (event: OutputEvent | PhaseEvent) => void;

/** Waits in real time (the worker's own setTimeout); a test can hand in a fake. */
export type Sleep = (ms: number) => Promise<void>;

/** The compiled WebAssembly files: the engine and its two extensions (TextEncoder and TextDecoder, structuredClone). */
export interface JsEngineModules { engine: WebAssembly.Module; encoding: WebAssembly.Module; structuredClone: WebAssembly.Module }

/** What the worker reports for a failure of the engine itself. The code throwing is a result, not a failure. */
export function asEngineFailure(e: unknown): JsError {
  return e instanceof JsError ? e : new JsError(ERR.engine_crash, 'engine_crash');
}

interface Hooks { fire: JSValueHandle; inspect: JSValueHandle; describe: JSValueHandle }
interface Rejection { promise: JSValueHandle; reason: JSValueHandle }

/** Engine messages (fd_write) are dropped: nothing the engine prints belongs in the worker's console. */
const quietWasi = (memory: WebAssembly.Memory) => ({
  fd_write: (_fd: number, iovs: number, count: number, written: number): number => {
    const view = new DataView(memory.buffer);
    let n = 0;
    for (let i = 0; i < count; i++) n += view.getUint32(iovs + i * 8 + 4, true);
    view.setUint32(written, n, true);
    return 0;
  },
});

/**
 * Runs code on the compiled QuickJS modules. Each run gets a new WebAssembly instance with its own memory, dropped at
 * the end, so nothing the code changes (globals, prototypes, timers, the engine's memory) reaches the next run.
 * Everything that touches the page (events, the clock, waiting) is handed in, so the engine test can run it in Node.
 *
 * The bridge between the host and QuickJS passes only strings, numbers and byte buffers, through the fixed host
 * functions listed in js-prelude.ts. No host object goes into the VM and no host code walks a VM object.
 */
export class JsEngine {
  constructor(
    private readonly modules: JsEngineModules,
    private readonly now: () => number = () => Date.now(),
    private readonly sleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  async run(job: JsRunJob, emit: Emit): Promise<RunResult> {
    const { source, stdin, files, limitMs } = job;
    if (utf8Length(source) > LIMITS.maxSourceBytes) throw new JsError(ERR.source_too_big, 'source_too_big');
    if (stdin.length > LIMITS.maxStdinChars) throw new JsError(ERR.input_too_big, 'input_too_big');
    const data = this.dataFiles(files);

    const started = this.now();
    const deadline = limitMs > 0 ? started + limitMs : Infinity;
    const batcher = new OutputBatcher(this.now);
    const post = (chunks: { stream: Stream; text: string }[]) => {
      for (const c of chunks) emit({ type: 'output', stream: c.stream, text: c.text });
    };
    const feeder = new StdinFeeder(stdin);
    const timers = new TimerQueue(LIMITS.maxTimers, LIMITS.minIntervalMs);
    const written = new Map<string, Uint8Array>();
    let writtenBytes = 0;
    let skippedFiles = 0;
    let interrupted = false;
    let overflowed = false;
    /** A trap of the engine during a host call. The bridge would hand it to the code as an ordinary error; the run ends instead. */
    const trap: { error: unknown } = { error: null };

    const extensions: ExtensionDescriptor[] = [
      { name: 'encoding', wasm: this.modules.encoding },
      { name: 'structured-clone', wasm: this.modules.structuredClone },
    ];
    /** Rejected promises nobody handles yet, by the promise's identity (each is kept alive here, so an identity is not reused). */
    const rejections = new Map<number, Rejection>();
    const forget = (promise: JSValueHandle) => {
      const id = promise.identity;
      const r = rejections.get(id);
      if (!r) return;
      rejections.delete(id);
      r.promise.dispose();
      r.reason.dispose();
    };
    const vm = await QuickJS.create({
      wasm: this.modules.engine,
      extensions,
      wasi: quietWasi,
      memoryLimit: LIMITS.memoryBytes,
      maxStackSize: LIMITS.stackBytes,
      interruptHandler: () => {
        if (this.now() >= deadline) interrupted = true;
        return interrupted || trap.error !== null;
      },
      onUnhandledRejection: (promise, reason, isHandled) => {
        if (isHandled) forget(promise);
        else rejections.set(promise.identity, { promise: promise.dup(), reason: reason.dup() });
      },
    });

    const result: RunResult = { status: 'ok', module: false, unfinished: false, importFailed: false, memory: false, truncated: false, files: [], skippedFiles: 0, ms: 0, restart: false };
    emit({ type: 'phase', phase: 'running' });
    try {
      const hooks = this.install(vm, {
        write: (stream, text) => post(batcher.write(stream, text)),
        budget: () => (batcher.truncated ? 0 : LIMITS.maxOutputChars - batcher.used),
        prompt: () => feeder.next(),
        fileList: () => JSON.stringify([...data].map(([name, bytes]) => ({ name, size: bytes.byteLength }))),
        fileText: (name) => {
          const f = data.get(name);
          return f ? new TextDecoder().decode(f) : null;
        },
        fileBytes: (name) => data.get(name) ?? null,
        fileWrite: (name, size) => {
          const clean = dataFileName(name);
          const before = written.get(clean)?.byteLength ?? 0;
          if (!written.has(clean) && written.size >= LIMITS.maxOutputFiles) return (skippedFiles++, WRITE_REFUSED.tooMany);
          if (size > LIMITS.maxOutputFileBytes) return (skippedFiles++, WRITE_REFUSED.tooBig);
          if (writtenBytes - before + size > LIMITS.maxOutputTotalBytes) return (skippedFiles++, WRITE_REFUSED.total);
          return clean;
        },
        store: (name, bytes) => {
          writtenBytes += bytes.byteLength - (written.get(name)?.byteLength ?? 0);
          written.set(name, bytes);
        },
        timerSet: (id, delay, repeat) => timers.add(id, delay, repeat, this.now()),
        timerClear: (id) => timers.clear(id),
        trapped: (e) => (trap.error ??= e),
      });

      // 1. Compile as a script; on a syntax error, try a module (top-level await, import, export).
      let uncaught: JSValueHandle | null = null;
      /** The promise of a module, or of a script whose last value is one, until it settles. */
      const awaited: { promise: JSValueHandle | null } = { promise: null };
      const scriptError = this.attempt(() => vm.evalCode(source, MAIN_FILE, EvalFlags.TYPE_GLOBAL | EvalFlags.COMPILE_ONLY).dispose());
      if (scriptError) {
        const moduleError = this.attempt(() => vm.evalCode(source, MAIN_FILE, EvalFlags.TYPE_MODULE | EvalFlags.COMPILE_ONLY).dispose());
        if (moduleError) {
          // A module that compiles but imports something fails here already ("could not load module"): that is the error to show.
          const text = this.describe(vm, hooks, moduleError);
          const imports = isImportError(text);
          uncaught = imports || moduleErrorIsReal(this.describe(vm, hooks, scriptError), text) ? moduleError : scriptError;
          result.module = imports;
        } else result.module = true;
      } else if (this.awaitsAtTopLevel(vm, source)) result.module = true;

      // 2. Run it. A script gives its completion value (the last expression); a module gives a promise.
      if (!uncaught) {
        uncaught = this.attempt(() => {
          const v = vm.evalCode(source, MAIN_FILE, result.module ? EvalFlags.TYPE_MODULE : EvalFlags.TYPE_GLOBAL);
          if (result.module || v.isPromise) awaited.promise = v;
          else result.value = this.show(vm, hooks, v);
        });
      }

      // 3. The event loop: jobs first, then the earliest timer, until nothing is left or the deadline passes.
      let reported = 0;
      while (!uncaught && !interrupted && !trap.error) {
        uncaught = this.attempt(() => {
          while (!interrupted && !trap.error && vm.executePendingJob()) if (this.now() >= deadline) interrupted = true;
        });
        if (uncaught || interrupted || trap.error) break;
        const pending = awaited.promise;
        if (pending && pending.promiseState !== 0) {
          // The rejection of a module is its uncaught error. That of a script's last value is reported below, like any other.
          if (result.module) forget(pending);
          const settled = await vm.resolvePromise(pending);
          if ('error' in settled) {
            // It ends the run below, after the other promise errors so far are printed.
            if (result.module) uncaught = settled.error;
          } else if (!result.module) result.value = this.show(vm, hooks, settled.value);
          awaited.promise = null;
        }
        // As in a browser: a rejection still unhandled once the jobs are done is an error, and the code goes on.
        for (const r of [...rejections.values()]) {
          result.status = 'error';
          const text = this.describe(vm, hooks, r.reason);
          if (isImportError(text)) result.importFailed = true;
          if (reported++ < LIMITS.maxRejections) post(batcher.write('err', `Uncaught (in promise) ${trimStack(text).replace(/^Uncaught /, '')}\n`));
          else if (reported === LIMITS.maxRejections + 1) post(batcher.write('err', '… more unhandled promise errors are not shown\n'));
          forget(r.promise);
        }
        if (uncaught) break;
        const at = timers.nextAt();
        if (at === null) {
          // Reporting an error formats it in the engine, which may have queued new jobs.
          if (vm.hasPendingJob()) continue;
          break;
        }
        const until = Math.min(at, deadline);
        const wait = until - this.now();
        if (wait > 0) {
          post(batcher.flush());
          await this.sleep(wait);
        }
        if (this.now() >= deadline) {
          interrupted = true;
          break;
        }
        const id = timers.takeDue(this.now());
        if (id === null) continue;
        uncaught = this.attempt(() => {
          const idHandle = vm.newNumber(id);
          try {
            vm.callFunction(hooks.fire, vm.undefined, idHandle).dispose();
          } finally {
            idHandle.dispose();
          }
        });
      }

      // 4. The outcome.
      if (trap.error) throw trap.error;
      if (interrupted) result.status = 'timeout';
      else if (uncaught) {
        result.status = 'error';
        // Room to format the error, even when the code used up its memory.
        vm._getExports().qjs_set_memory_limit(LIMITS.memoryBytes + LIMITS.reportMemoryBytes);
        const text = this.describe(vm, hooks, uncaught);
        result.error = trimStack(text);
        result.memory = isMemoryError(text);
        if (isImportError(text)) result.importFailed = true;
      } else if (awaited.promise) {
        // Nothing is left that could settle it: a top-level await that never ends, or a last value that stays pending.
        if (result.module) result.unfinished = true;
        else result.value = this.show(vm, hooks, awaited.promise);
      }
      if (trap.error) throw trap.error;
    } catch (e) {
      if (!isStackOverflow(e)) throw e;
      // Deep recursion in the engine's native code (JSON, toString) can use up the browser's stack before the engine's
      // own limit. For the visitor it is the same error; this instance is dropped below and the worker replaced.
      overflowed = true;
      result.status = 'error';
      result.error = 'RangeError: Maximum call stack size exceeded';
    } finally {
      post(batcher.flush());
      result.truncated = batcher.truncated;
      result.files = [...written].map(([name, bytes]): WrittenFile => ({ name, data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer }));
      result.skippedFiles = skippedFiles;
      result.ms = Math.round(this.now() - started);
      // A run that used much memory ends its worker, so a phone gets the memory back at once.
      result.restart = overflowed || vm.getLinearMemorySize() > LIMITS.restartWasmBytes;
      vm.dispose();
    }
    return result;
  }

  private dataFiles(files: readonly DataFile[]): Map<string, Uint8Array> {
    if (!Array.isArray(files) || files.length > LIMITS.maxInputFiles) throw new JsError(ERR.bad_files, 'bad_files');
    const out = new Map<string, Uint8Array>();
    let total = 0;
    for (const f of files) {
      if (!f || typeof f.name !== 'string' || !isArrayBuffer(f.data)) throw new JsError(ERR.bad_files, 'bad_files');
      total += f.data.byteLength;
      if (f.data.byteLength > LIMITS.maxInputFileBytes || total > LIMITS.maxInputTotalBytes) throw new JsError(ERR.bad_files, 'bad_files');
      const name = dataFileName(f.name, new Set(out.keys()));
      out.set(name, new Uint8Array(f.data));
    }
    return out;
  }

  /** Runs a step in the engine. Returns what the code threw, or null. A failure of the engine itself is thrown on. */
  private attempt(step: () => void): JSValueHandle | null {
    try {
      step();
      return null;
    } catch (e) {
      if (e instanceof JSException) return e.handle;
      throw e;
    }
  }

  /**
   * True for code that compiles as a script only because a script reads `await` as a name: `await (x)` is a call there and
   * `await [x]` an index. In a module `await` is a keyword, so the engine itself can tell: the code must compile as a
   * module, and must not compile inside a plain function of a module, where only an `await` of its own is refused.
   * Code that declares something named await does not compile as a module and stays a script. Nothing runs here.
   */
  private awaitsAtTopLevel(vm: QuickJS, source: string): boolean {
    if (!/\bawait\b/.test(source)) return false;
    const compile = (code: string): string | null => {
      const error = this.attempt(() => vm.evalCode(code, MAIN_FILE, EvalFlags.TYPE_MODULE | EvalFlags.COMPILE_ONLY).dispose());
      if (!error) return null;
      const message = this.text(() => error.getProp('message')) ?? '';
      error.dispose();
      return message;
    };
    return compile(source) === null && compile(`function f() {\n${source}\n}`) === "unexpected 'await' keyword";
  }

  /** The value of the last expression as text, formatted in the realm; nothing for undefined. */
  private show(vm: QuickJS, hooks: Hooks, v: JSValueHandle): string | undefined {
    if (v.isUndefined) return undefined;
    const max = vm.newNumber(LIMITS.maxValueChars + 1);
    const text = this.text(() => vm.callFunction(hooks.inspect, vm.undefined, v, max));
    max.dispose();
    return clip(text ?? '[value that could not be shown]', LIMITS.maxValueChars);
  }

  private describe(vm: QuickJS, hooks: Hooks, e: JSValueHandle): string {
    return (this.text(() => vm.callFunction(hooks.describe, vm.undefined, e)) ?? 'Uncaught exception').slice(0, LIMITS.maxErrorChars * 2);
  }

  /** The string a hook returned, or null when it threw or gave something else. */
  private text(call: () => JSValueHandle): string | null {
    let text: string | null = null;
    this.attempt(() => call().consume((h) => (text = h.isString ? h.toString() : null)))?.dispose();
    return text;
  }

  /**
   * Defines the host functions on a fresh object, runs the prelude with it, and returns the prelude's hooks. Every host
   * function checks the type and size of each argument and returns a number, a string, null or a fresh ArrayBuffer;
   * a failure in one of them reaches the code as the engine's own error or a fixed text, never as a host error (it would carry a host stack).
   */
  private install(vm: QuickJS, host: HostImpl): Hooks {
    const num = (h: JSValueHandle | undefined): number | null => (h?.isNumber ? h.toNumber() : null);
    const str = (h: JSValueHandle | undefined, max: number): string | null => (h?.isString && h.length <= max ? h.toString() : null);
    const fns: Record<string, (...args: JSValueHandle[]) => JSValueHandle> = {
      write: (s, t) => {
        const stream = num(s);
        const text = str(t, LIMITS.maxOutputChars + 1);
        if ((stream === 0 || stream === 1) && text !== null) host.write(stream === 1 ? 'err' : 'out', text);
        return vm.undefined;
      },
      budget: () => vm.newNumber(Math.max(0, host.budget())),
      prompt: () => {
        const line = host.prompt();
        return line === null ? vm.null : vm.newString(line);
      },
      fileList: () => vm.newString(host.fileList()),
      fileText: (n) => {
        const name = str(n, 1000);
        const text = name === null ? null : host.fileText(name);
        return text === null ? vm.null : vm.newString(text);
      },
      fileBytes: (n) => {
        const name = str(n, 1000);
        const bytes = name === null ? null : host.fileBytes(name);
        return bytes === null ? vm.null : vm.newArrayBuffer(bytes);
      },
      fileWrite: (n, d, l) => {
        const name = str(n, 1000);
        const claimed = num(l);
        if (name === null || claimed === null || !Number.isFinite(claimed) || claimed < 0 || !d) return vm.newNumber(WRITE_REFUSED.badData);
        // The size is checked before any bytes are copied out of the VM (a string has at least as many UTF-8 bytes as code units).
        const ok = host.fileWrite(name, claimed);
        if (typeof ok === 'number') return vm.newNumber(ok);
        let bytes: Uint8Array;
        if (d.isString) {
          const text = str(d, LIMITS.maxOutputFileBytes);
          if (text === null) return vm.newNumber(WRITE_REFUSED.tooBig);
          bytes = new TextEncoder().encode(text);
        } else bytes = d.toUint8Array();
        // The real size, measured on the host.
        const again = host.fileWrite(name, bytes.byteLength);
        if (typeof again === 'number') return vm.newNumber(again);
        host.store(again, bytes);
        return vm.newString(again);
      },
      timerSet: (i, d, r) => {
        const id = num(i);
        const delay = num(d);
        const repeat = num(r);
        if (id === null || !Number.isSafeInteger(id) || delay === null || (repeat !== 0 && repeat !== 1)) return vm.newNumber(0);
        return vm.newNumber(host.timerSet(id, delay, repeat === 1) ? 1 : 0);
      },
      timerClear: (i) => {
        const id = num(i);
        if (id !== null) host.timerClear(id);
        return vm.undefined;
      },
      promiseState: (v) => vm.newNumber(v?.isPromise ? v.promiseState : -1),
    };

    // The engine copies what a host function returns, so each result can go once the next call comes in.
    let last: JSValueHandle | null = null;
    const hostObj = vm.newObject();
    for (const [name, impl] of Object.entries(fns)) {
      const fn = vm.newFunction(name, (...args) => {
        last?.dispose();
        last = null;
        try {
          return (last = impl(...args));
        } catch (e) {
          // Out of memory inside the engine stays that error. Anything else: a plain text, so no host stack gets in.
          if (e instanceof JSException) throw e;
          if (isEngineTrap(e)) host.trapped(e);
          throw 'The sandbox could not do this.';
        }
      });
      hostObj.setProp(name, fn);
      fn.dispose();
    }
    try {
      const api = vm.evalCode(preludeSource(), PRELUDE_FILE).consume((make) => vm.callFunction(make, vm.undefined, hostObj));
      hostObj.dispose();
      return api.consume((a) => ({ fire: a.getProp('fire'), inspect: a.getProp('inspect'), describe: a.getProp('describe') }));
    } catch {
      throw new JsError(ERR.engine_crash, 'engine_crash');
    }
  }
}

interface HostImpl {
  write(stream: Stream, text: string): void;
  budget(): number;
  prompt(): string | null;
  fileList(): string;
  fileText(name: string): string | null;
  fileBytes(name: string): Uint8Array | null;
  /** The cleaned name when a file of this size may be saved, or a WRITE_REFUSED code. */
  fileWrite(name: string, size: number): string | number;
  store(name: string, bytes: Uint8Array): void;
  timerSet(id: number, delay: number, repeat: boolean): boolean;
  timerClear(id: number): void;
  /** The engine failed inside a host call: the run must end. */
  trapped(e: unknown): void;
}
