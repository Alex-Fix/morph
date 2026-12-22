import type { QuickJSContext, QuickJSHandle, QuickJSRuntime, QuickJSWASMModule } from 'quickjs-emscripten-core';
import { dataFileName } from '../../core/sandbox/sandbox-files';
import { DataFile, OutputEvent, PhaseEvent, Stream, utf8Length } from '../../core/sandbox/sandbox-model';
import { OutputBatcher } from '../../core/sandbox/sandbox-output';
import { StdinFeeder } from '../../core/sandbox/stdin';
import { clip, isImportError, isMemoryError, trimStack } from './js-errors';
import { JsRunJob } from './js-job';
import { ERR, JsError, LIMITS, RunResult, WrittenFile } from './js-model';
import { MAIN_FILE, PRELUDE_FILE, preludeSource, WRITE_REFUSED } from './js-prelude';
import { isArrayBuffer } from './js-protocol';
import { TimerQueue } from './js-timers';

/** Sends a worker event to the page. */
export type Emit = (event: OutputEvent | PhaseEvent) => void;

/** Waits in real time (the worker's own setTimeout); a test can hand in a fake. */
export type Sleep = (ms: number) => Promise<void>;

/** What the worker reports for a failure of the engine itself. The code throwing is a result, not a failure. */
export function asEngineFailure(e: unknown): JsError {
  return e instanceof JsError ? e : new JsError(ERR.engine_crash, 'engine_crash');
}

interface Hooks { fire: QuickJSHandle; inspect: QuickJSHandle; describe: QuickJSHandle }

/**
 * Runs code on a loaded QuickJS module. Each run gets a new runtime and context, disposed at the end, so nothing the
 * code changes (globals, prototypes, timers) reaches the next run. Everything that touches the page (events, the
 * clock, waiting) is handed in, so the engine test can run it in Node.
 *
 * The bridge between the host and QuickJS passes only strings, numbers and byte buffers, through the fixed host
 * functions listed in js-prelude.ts. No host object goes into the VM and no host code walks a VM object.
 */
export class JsEngine {
  constructor(
    private readonly mod: QuickJSWASMModule,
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

    const rt: QuickJSRuntime = this.mod.newRuntime();
    rt.setMemoryLimit(LIMITS.memoryBytes);
    rt.setMaxStackSize(LIMITS.stackBytes);
    rt.setInterruptHandler(() => {
      if (this.now() >= deadline) interrupted = true;
      return interrupted;
    });
    const ctx = rt.newContext();
    const owned: QuickJSHandle[] = [];
    const keep = (h: QuickJSHandle) => (owned.push(h), h);

    const result: RunResult = { status: 'ok', module: false, importFailed: false, memory: false, truncated: false, files: [], skippedFiles: 0, ms: 0, restart: false };
    emit({ type: 'phase', phase: 'running' });
    try {
      const hooks = this.install(ctx, keep, {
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
      });

      // 1. Compile as a script; on a syntax error, try a module (top-level await, import, export).
      let uncaught: QuickJSHandle | null = null;
      let awaited: QuickJSHandle | null = null;
      const asScript = ctx.evalCode(source, MAIN_FILE, { type: 'global', compileOnly: true });
      if (asScript.error) {
        const scriptError = keep(asScript.error);
        const asModule = ctx.evalCode(source, MAIN_FILE, { type: 'module', compileOnly: true });
        if (asModule.error) {
          // A module that compiles but imports something fails here already ("could not load module"): that is the error to show.
          const moduleError = keep(asModule.error);
          const imports = isImportError(this.describe(ctx, hooks, moduleError));
          uncaught = imports ? moduleError : scriptError;
          result.module = imports;
        } else {
          asModule.value.dispose();
          result.module = true;
        }
      } else asScript.value.dispose();

      // 2. Run it. A script gives its completion value (the last expression); a module gives a promise.
      if (!uncaught) {
        const ran = ctx.evalCode(source, MAIN_FILE, { type: result.module ? 'module' : 'global' });
        if (ran.error) uncaught = keep(ran.error);
        else {
          const v = keep(ran.value);
          if (result.module || this.promiseState(ctx, v) >= 0) awaited = v;
          else result.value = this.show(ctx, hooks, v);
        }
      }

      // 3. The event loop: jobs first, then the earliest timer, until nothing is left or the deadline passes.
      while (!uncaught && !interrupted) {
        while (rt.hasPendingJob() && !interrupted) {
          const jobs = rt.executePendingJobs();
          if (jobs.error) {
            uncaught = keep(jobs.error);
            break;
          }
        }
        if (uncaught || interrupted) break;
        if (awaited) {
          const state = ctx.getPromiseState(awaited);
          if (state.type === 'rejected') {
            uncaught = keep(state.error);
            break;
          }
          if (state.type === 'fulfilled') {
            if (!state.notAPromise) {
              if (!result.module) result.value = this.show(ctx, hooks, state.value);
              state.value.dispose();
            }
            awaited = null;
          }
        }
        const at = timers.nextAt();
        if (at === null) break;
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
        const idHandle = ctx.newNumber(id);
        const fired = ctx.callFunction(hooks.fire, ctx.undefined, idHandle);
        idHandle.dispose();
        if (fired.error) uncaught = keep(fired.error);
        else fired.value.dispose();
      }

      // 4. The outcome.
      if (interrupted) result.status = 'timeout';
      else if (uncaught) {
        result.status = 'error';
        // Room to format the error, even when the code used up its memory.
        rt.setMemoryLimit(LIMITS.memoryBytes + LIMITS.reportMemoryBytes);
        const text = this.describe(ctx, hooks, uncaught);
        result.error = trimStack(text);
        result.memory = isMemoryError(text);
        result.importFailed = isImportError(text);
      }
    } finally {
      post(batcher.flush());
      result.truncated = batcher.truncated;
      result.files = [...written].map(([name, bytes]): WrittenFile => ({ name, data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer }));
      result.skippedFiles = skippedFiles;
      result.ms = Math.round(this.now() - started);
      try {
        for (const h of owned) if (h.alive) h.dispose();
        ctx.dispose();
        rt.dispose();
      } catch {
        // A handle left alive makes QuickJS assert: this module cannot be trusted any more.
        result.restart = true;
      }
      try {
        if (this.mod.getWasmMemory().buffer.byteLength > LIMITS.restartWasmBytes) result.restart = true;
      } catch {
        result.restart = true;
      }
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

  /** -1 when the handle is not a promise, else 0 pending, 1 fulfilled, 2 rejected. Disposes what the check returns. */
  private promiseState(ctx: QuickJSContext, h: QuickJSHandle): number {
    const s = ctx.getPromiseState(h);
    if (s.type === 'fulfilled') {
      if (s.notAPromise) return -1;
      s.value.dispose();
      return 1;
    }
    if (s.type === 'rejected') {
      s.error.dispose();
      return 2;
    }
    return 0;
  }

  /** The value of the last expression as text, formatted in the realm; nothing for undefined. */
  private show(ctx: QuickJSContext, hooks: Hooks, v: QuickJSHandle): string | undefined {
    if (ctx.typeof(v) === 'undefined') return undefined;
    const max = ctx.newNumber(LIMITS.maxValueChars + 1);
    const r = ctx.callFunction(hooks.inspect, ctx.undefined, v, max);
    max.dispose();
    if (r.error) {
      r.error.dispose();
      return '[value that could not be shown]';
    }
    const text = ctx.typeof(r.value) === 'string' ? ctx.getString(r.value) : '[value that could not be shown]';
    r.value.dispose();
    return clip(text, LIMITS.maxValueChars);
  }

  private describe(ctx: QuickJSContext, hooks: Hooks, e: QuickJSHandle): string {
    const r = ctx.callFunction(hooks.describe, ctx.undefined, e);
    if (r.error) {
      r.error.dispose();
      return 'Uncaught exception';
    }
    const text = ctx.typeof(r.value) === 'string' ? ctx.getString(r.value) : 'Uncaught exception';
    r.value.dispose();
    return text.slice(0, LIMITS.maxErrorChars * 2);
  }

  /**
   * Defines the host functions on a fresh object, runs the prelude with it, and returns the prelude's hooks. Every host
   * function checks the type and size of each argument and returns a number, a string, null or a fresh ArrayBuffer;
   * none of them throws into the VM (a host exception would carry host text).
   */
  private install(ctx: QuickJSContext, keep: (h: QuickJSHandle) => QuickJSHandle, host: HostImpl): Hooks {
    const num = (h: QuickJSHandle | undefined): number | null => (h && ctx.typeof(h) === 'number' ? ctx.getNumber(h) : null);
    const str = (h: QuickJSHandle | undefined, max: number): string | null => {
      if (!h || ctx.typeof(h) !== 'string') return null;
      const lenHandle = ctx.getProp(h, 'length');
      const len = ctx.typeof(lenHandle) === 'number' ? ctx.getNumber(lenHandle) : Infinity;
      lenHandle.dispose();
      return len <= max ? ctx.getString(h) : null;
    };
    const fns: Record<string, (...args: QuickJSHandle[]) => QuickJSHandle | undefined> = {
      write: (s, t) => {
        const stream = num(s);
        const text = str(t, LIMITS.maxOutputChars + 1);
        if ((stream === 0 || stream === 1) && text !== null) host.write(stream === 1 ? 'err' : 'out', text);
        return undefined;
      },
      budget: () => ctx.newNumber(Math.max(0, host.budget())),
      prompt: () => {
        const line = host.prompt();
        return line === null ? ctx.null : ctx.newString(line);
      },
      fileList: () => ctx.newString(host.fileList()),
      fileText: (n) => {
        const name = str(n, 1000);
        const text = name === null ? null : host.fileText(name);
        return text === null ? ctx.null : ctx.newString(text);
      },
      fileBytes: (n) => {
        const name = str(n, 1000);
        const bytes = name === null ? null : host.fileBytes(name);
        return bytes === null ? ctx.null : ctx.newArrayBuffer(bytes.slice().buffer);
      },
      fileWrite: (n, d, l) => {
        const name = str(n, 1000);
        const claimed = num(l);
        if (name === null || claimed === null || !Number.isFinite(claimed) || claimed < 0 || !d) return ctx.newNumber(WRITE_REFUSED.badData);
        // The size is checked before any bytes are copied out of the VM (a string has at least as many UTF-8 bytes as code units).
        const ok = host.fileWrite(name, claimed);
        if (typeof ok === 'number') return ctx.newNumber(ok);
        let bytes: Uint8Array;
        if (ctx.typeof(d) === 'string') {
          const text = str(d, LIMITS.maxOutputFileBytes);
          if (text === null) return ctx.newNumber(WRITE_REFUSED.tooBig);
          bytes = new TextEncoder().encode(text);
        } else {
          const view = ctx.getArrayBuffer(d);
          try {
            bytes = view.value.slice();
          } finally {
            view.dispose();
          }
        }
        // The real size, measured on the host.
        const again = host.fileWrite(name, bytes.byteLength);
        if (typeof again === 'number') return ctx.newNumber(again);
        host.store(again, bytes);
        return ctx.newString(again);
      },
      timerSet: (i, d, r) => {
        const id = num(i);
        const delay = num(d);
        const repeat = num(r);
        if (id === null || !Number.isSafeInteger(id) || delay === null || (repeat !== 0 && repeat !== 1)) return ctx.newNumber(0);
        return ctx.newNumber(host.timerSet(id, delay, repeat === 1) ? 1 : 0);
      },
      timerClear: (i) => {
        const id = num(i);
        if (id !== null) host.timerClear(id);
        return undefined;
      },
      promiseState: (v) => ctx.newNumber(v ? this.promiseState(ctx, v) : -1),
    };

    const hostObj = ctx.newObject();
    try {
      for (const [name, impl] of Object.entries(fns)) {
        const fn = ctx.newFunction(name, (...args) => {
          try {
            return impl(...args);
          } catch {
            // A failure inside the host function (for example while copying a buffer): the code gets undefined, never host text.
            return undefined;
          }
        });
        ctx.setProp(hostObj, name, fn);
        fn.dispose();
      }
      const compiled = ctx.evalCode(preludeSource(), PRELUDE_FILE, { type: 'global' });
      if (compiled.error) {
        compiled.error.dispose();
        throw new JsError(ERR.engine_crash, 'engine_crash');
      }
      const made = ctx.callFunction(compiled.value, ctx.undefined, hostObj);
      compiled.value.dispose();
      if (made.error) {
        made.error.dispose();
        throw new JsError(ERR.engine_crash, 'engine_crash');
      }
      const api = made.value;
      try {
        return { fire: keep(ctx.getProp(api, 'fire')), inspect: keep(ctx.getProp(api, 'inspect')), describe: keep(ctx.getProp(api, 'describe')) };
      } finally {
        api.dispose();
      }
    } finally {
      hostObj.dispose();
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
}
