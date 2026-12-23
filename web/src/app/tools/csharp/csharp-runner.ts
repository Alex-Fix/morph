import { InjectionToken } from '@angular/core';
import { utf8Length } from '../../core/sandbox/sandbox-model';
import { hasWasmSimd } from '../../core/sandbox/wasm-simd';
import { RunOptions, ToolAbortedError, ToolError, ToolRunner } from '../../core/tool-runner/tool-runner';
import { Engine, ENGINE_URL, parseEngine } from './csharp-assets';
import { CSharpJob, CSharpResult } from './csharp-job';
import { ERR, FailureKind, LIMITS } from './csharp-model';
import { parseCompiled, parseRun, startFailure } from './csharp-protocol';

const fail = (kind: FailureKind) => new ToolError(ERR[kind], kind);

/** What the runner needs from the browser; a test hands in its own. */
export interface Browser {
  createWorker(url: string): Worker;
  fetch(url: string, init: RequestInit): Promise<Response>;
  hasSimd(): boolean;
}

/** One .NET worker. It asks for nothing itself: it gets its files here, and answers on a port that only the worker's own script holds. */
class EngineWorker {
  readonly ready: Promise<void>;
  private readonly port: MessagePort;
  private settle: { resolve(answer: unknown): void; reject(e: Error): void; onOutput?: (event: unknown) => void } | undefined;
  private broken: Error | undefined;

  constructor(private readonly worker: Worker, files: Record<string, ArrayBuffer>) {
    const { port1, port2 } = new MessageChannel();
    this.port = port1;
    port1.onmessage = (e: MessageEvent) => {
      if ((e.data as { type?: unknown } | null)?.type === 'output') return this.settle?.onOutput?.(e.data);
      this.settle?.resolve(e.data);
      this.settle = undefined;
    };
    let started = false;
    worker.onerror = (e) => {
      e.preventDefault?.();
      this.end(fail(started ? 'engine_crash' : 'load_failed'));
    };
    this.ready = this.answer().then((a) => {
      const { type, error } = (a ?? {}) as { type?: unknown; error?: unknown };
      if (type === 'ready') {
        started = true;
        return;
      }
      // Nothing of the visitor's is in the worker yet, so this text is only about the engine (for example policy_missing: the server does not send the sandbox policy).
      console.error('C# sandbox: the engine did not start:', error);
      const reason = fail(startFailure(error));
      this.end(reason); // or it would keep its memory, and a failed spare would be handed out
      throw reason;
    });
    this.ready.catch(() => undefined); // a spare may fail while nobody waits for it; the next run hears of it
    worker.postMessage({ files, port: port2 }, [port2]);
  }

  /** Sends one message and waits for the answer; output that comes before it goes to `onOutput`. */
  ask(message: unknown, onOutput?: (event: unknown) => void): Promise<unknown> {
    const answer = this.answer(onOutput);
    if (!this.broken) this.port.postMessage(message);
    return answer;
  }

  end(reason: Error = new ToolAbortedError()): void {
    if (this.broken) return;
    this.broken = reason;
    this.worker.terminate();
    this.port.close();
    this.settle?.reject(reason);
    this.settle = undefined;
  }

  get ended(): boolean {
    return this.broken !== undefined;
  }

  private answer(onOutput?: (event: unknown) => void): Promise<unknown> {
    if (this.broken) return Promise.reject(this.broken);
    return new Promise((resolve, reject) => (this.settle = { resolve, reject, onOutput }));
  }
}

/**
 * Two kinds of worker: one that compiles and stays, and one per run that is ended afterwards, so no run sees what another
 * left behind. The next run worker is started ahead. Aborting ends the worker that is busy.
 */
export class CSharpRunner implements ToolRunner<CSharpJob, CSharpResult> {
  private engine: Engine | undefined;
  private readonly files = new Map<string, ArrayBuffer>();
  private compiler: EngineWorker | undefined;
  private spare: EngineWorker | undefined;
  private busy: EngineWorker | undefined;
  private disposed = false;
  /** False when this browser cannot run .NET at all. */
  readonly supported: boolean;

  constructor(private readonly browser: Browser) {
    this.supported = browser.hasSimd();
  }

  /** Where the licence texts are; null before the engine has loaded. */
  get noticeUrl(): string | null {
    return this.engine ? `${this.engine.base}NOTICE.txt` : null;
  }

  async run(job: CSharpJob, options: RunOptions = {}): Promise<CSharpResult> {
    const { signal } = options;
    if (signal?.aborted) throw new ToolAbortedError();
    this.disposed = false;
    switch (job.op) {
      case 'init': return this.init(options);
      case 'compile': return this.compile(job.source, signal);
      case 'run': return this.execute(job, options);
    }
  }

  /** Ends every worker and lets go of the engine files; the browser's cache has them for the next time. */
  dispose(): void {
    this.disposed = true;
    this.files.clear();
    for (const w of [this.compiler, this.spare, this.busy]) w?.end();
    this.compiler = this.spare = this.busy = undefined;
  }

  private async init({ signal, onProgress }: RunOptions): Promise<CSharpResult> {
    if (!this.supported) throw fail('not_supported');
    const compiler = await this.startCompiler(signal, onProgress);
    await this.guard(compiler, signal, compiler.ready);
    // The first run worker starts only now: both at once would take twice the memory while loading.
    await this.guard(this.startSpare(), signal, this.spare!.ready);
    return { op: 'ready' };
  }

  private async compile(source: string, signal?: AbortSignal): Promise<CSharpResult> {
    if (utf8Length(source) > LIMITS.maxSourceBytes) throw fail('source_too_big');
    const compiler = await this.startCompiler(signal);
    await this.guard(compiler, signal, compiler.ready);
    const answer = parseCompiled(await this.guard(compiler, signal, compiler.ask({ source })));
    if (answer) return answer;
    // Code can break the compiler too, for example with ten thousand brackets inside each other.
    compiler.end();
    throw fail('engine_crash');
  }

  private async execute(job: Extract<CSharpJob, { op: 'run' }>, { signal, onEvent }: RunOptions): Promise<CSharpResult> {
    if (job.stdin.length > LIMITS.maxStdinChars) throw fail('input_too_big');
    const total = job.files.reduce((n, f) => n + f.data.byteLength, 0);
    if (job.files.length > LIMITS.maxInputFiles || total > LIMITS.maxInputTotalBytes || job.files.some((f) => f.data.byteLength > LIMITS.maxInputFileBytes)) throw fail('bad_files');
    await this.load(signal);
    const worker = (this.busy = this.startSpare());
    this.spare = undefined;
    try {
      await this.guard(worker, signal, worker.ready);
      onEvent?.({ type: 'phase', phase: 'running' });
      const { dll, pdb, script } = job.program;
      const result = parseRun(await this.guard(worker, signal, worker.ask({ dll, pdb, script, stdin: job.stdin, files: job.files }, onEvent)));
      if (!result) throw fail('engine_crash');
      return { op: 'done', result };
    } finally {
      worker.end();
      this.busy = undefined;
      if (!this.disposed) this.startSpare();
    }
  }

  /** Waits for `work` of a worker; an abort ends that worker. */
  private async guard<T>(worker: EngineWorker, signal: AbortSignal | undefined, work: Promise<T>): Promise<T> {
    const abort = () => worker.end();
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    try {
      return await work;
    } finally {
      signal?.removeEventListener('abort', abort);
    }
  }

  private async startCompiler(signal?: AbortSignal, onProgress?: (fraction: number) => void): Promise<EngineWorker> {
    if (this.compiler && !this.compiler.ended) return this.compiler;
    const engine = await this.load(signal, onProgress);
    return (this.compiler = this.start(engine, 'compile.worker.js', engine.compiler));
  }

  /** The run worker that is started ahead, or a new one. Only after `load`. */
  private startSpare(): EngineWorker {
    if (this.spare && !this.spare.ended) return this.spare;
    return (this.spare = this.start(this.engine!, 'run.worker.js', this.engine!.runner));
  }

  private start(engine: Engine, script: string, names: readonly string[]): EngineWorker {
    const files: Record<string, ArrayBuffer> = {};
    for (const n of names) files[n] = this.files.get(n)!;
    return new EngineWorker(this.browser.createWorker(engine.base + script), files);
  }

  /** Fetches what is missing of the engine. After Stop, the files that had arrived are kept. */
  private async load(signal?: AbortSignal, onProgress?: (fraction: number) => void): Promise<Engine> {
    try {
      if (!this.engine) {
        const response = await this.browser.fetch(ENGINE_URL, { signal });
        const engine = response.ok ? parseEngine(await response.json()) : null;
        if (!engine) throw fail('load_failed');
        this.engine = engine;
      }
      const { base, files } = this.engine;
      const all = [...files.values()];
      const total = all.reduce((n, f) => n + f.size, 0);
      let done = all.reduce((n, f) => n + (this.files.has(f.name) ? f.size : 0), 0);
      onProgress?.(done / total); // also when nothing is missing, as after a stopped compile
      await Promise.all(all.filter((f) => !this.files.has(f.name)).map(async (f) => {
        const response = await this.browser.fetch(`${base}files/${f.name}`, { signal, integrity: f.integrity });
        if (!response.ok) throw fail('load_failed');
        this.files.set(f.name, await response.arrayBuffer());
        done += f.size;
        onProgress?.(done / total);
      }));
      return this.engine;
    } catch (e) {
      if (signal?.aborted) throw new ToolAbortedError();
      this.engine = undefined; // a new version may have been published since: ask again next time
      throw e instanceof ToolError ? e : fail('load_failed');
    }
  }
}

export const CSHARP_RUNNER = new InjectionToken<Pick<CSharpRunner, 'run' | 'dispose' | 'supported' | 'noticeUrl'>>('CSHARP_RUNNER', {
  factory: () =>
    new CSharpRunner({
      createWorker: (url) => new Worker(url, { type: 'module' }),
      fetch: (url, init) => fetch(url, init),
      hasSimd: hasWasmSimd,
    }),
});
