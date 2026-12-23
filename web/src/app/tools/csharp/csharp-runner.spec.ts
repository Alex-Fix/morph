import { describe, expect, it, vi } from 'vitest';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { CSharpJob } from './csharp-job';
import { CSharpRunner } from './csharp-runner';

const VERSION = '0123456789abcdef';
const ENGINE = { version: VERSION, files: [{ name: 'c.wasm', size: 6, integrity: 'sha256-c' }, { name: 'r.wasm', size: 4, integrity: 'sha256-r' }], compiler: ['c.wasm', 'r.wasm'], runner: ['r.wasm'] };
const RAN = { type: 'ran', result: { ms: 1, error: null, value: '2', exitCode: null }, files: [], skipped: 0, truncated: false, wasmMb: 80 };
const COMPILED = { type: 'compiled', result: { ok: true, mode: 'script' }, dll: new Uint8Array([1]), pdb: new Uint8Array([2]) };

/** Stands in for the two .NET workers. `answer` is null to stay silent. */
class FakeWorker {
  onerror: ((e: unknown) => void) | null = null;
  readonly terminate = vi.fn(() => { this.dead = true; });
  dead = false;
  port!: MessagePort;
  files: string[] = [];
  asked: unknown[] = [];
  constructor(readonly url: string, private readonly world: World) {}
  postMessage(m: { files: Record<string, ArrayBuffer>; port: MessagePort }) {
    this.port = m.port;
    this.files = Object.keys(m.files);
    this.port.onmessage = (e) => {
      this.asked.push(e.data);
      const a = this.url.includes('compile') ? this.world.compile : this.world.ran;
      for (const x of Array.isArray(a) ? a : [a]) if (x) this.port.postMessage(x);
    };
    this.port.postMessage(this.world.start);
  }
}
interface World { start: unknown; compile: unknown; ran: unknown }

function setup(over: Partial<World> & { simd?: boolean; fetch?: (url: string) => Response | undefined } = {}) {
  const world: World = { start: { type: 'ready' }, compile: COMPILED, ran: RAN, ...over };
  const workers: FakeWorker[] = [];
  const fetched: [string, string | undefined][] = [];
  const runner = new CSharpRunner({
    createWorker: (url) => { const w = new FakeWorker(url, world); workers.push(w); return w as unknown as Worker; },
    fetch: (url, init) => {
      fetched.push([url, init.integrity]);
      return Promise.resolve(over.fetch?.(url) ?? (url.endsWith('.json') ? new Response(JSON.stringify(ENGINE)) : new Response(new Uint8Array(4))));
    },
    hasSimd: () => over.simd ?? true,
  });
  return { runner, workers, fetched, world, live: () => workers.filter((w) => !w.dead).map((w) => w.url.split('/').at(-1)) };
}
const program = { dll: new Uint8Array([1]), pdb: new Uint8Array([2]), script: true };
const run: Extract<CSharpJob, { op: 'run' }> = { op: 'run', program, stdin: '', files: [] };

describe('CSharpRunner', () => {
  it('fetches every file once, with its hash, and starts one worker of each kind', async () => {
    const t = setup();
    const progress: number[] = [];
    expect(await t.runner.run({ op: 'init' }, { onProgress: (f) => progress.push(f) })).toEqual({ op: 'ready' });
    expect(t.fetched).toEqual([['/csharp/engine.json', undefined], [`/csharp/${VERSION}/files/c.wasm`, 'sha256-c'], [`/csharp/${VERSION}/files/r.wasm`, 'sha256-r']]);
    expect(progress.at(-1)).toBe(1);
    expect(t.workers.map((w) => [w.url, w.files])).toEqual([[`/csharp/${VERSION}/compile.worker.js`, ['c.wasm', 'r.wasm']], [`/csharp/${VERSION}/run.worker.js`, ['r.wasm']]]);
    expect(t.runner.noticeUrl).toBe(`/csharp/${VERSION}/NOTICE.txt`);
    t.runner.dispose();
    expect(t.live()).toEqual([]);
  });

  it('gives every run a fresh worker and keeps the compiler', async () => {
    const t = setup();
    await t.runner.run({ op: 'init' });
    expect(await t.runner.run({ op: 'compile', source: '1+1' })).toMatchObject({ op: 'compiled' });
    for (let i = 0; i < 2; i++) expect(await t.runner.run(run)).toMatchObject({ op: 'done', result: { status: 'ok', value: '2' } });
    const runs = t.workers.filter((w) => w.url.includes('run'));
    expect(runs.map((w) => [w.asked.length, w.dead])).toEqual([[1, true], [1, true], [0, false]]);
    expect(t.live()).toEqual(['compile.worker.js', 'run.worker.js']);
    expect(t.fetched).toHaveLength(3);
    t.runner.dispose();
  });

  it('streams output before the result, after saying that the run began', async () => {
    const t = setup({ ran: [{ type: 'output', stream: 'out', text: 'a' }, RAN] });
    await t.runner.run({ op: 'init' });
    const events: unknown[] = [];
    await t.runner.run(run, { onEvent: (e) => events.push(e) });
    expect(events).toEqual([{ type: 'phase', phase: 'running' }, { type: 'output', stream: 'out', text: 'a' }]);
    t.runner.dispose();
  });

  it('ends the run worker on abort and leaves the compiler alone', async () => {
    const t = setup({ ran: null });
    await t.runner.run({ op: 'init' });
    const abort = new AbortController();
    const going = t.runner.run(run, { signal: abort.signal, onEvent: () => abort.abort() });
    await expect(going).rejects.toBeInstanceOf(ToolAbortedError);
    expect(t.workers.map((w) => w.dead)).toEqual([false, true, false]);
    t.runner.dispose();
  });

  it('ends the compiler on abort and starts another for the next code', async () => {
    const t = setup({ compile: null });
    await t.runner.run({ op: 'init' });
    const abort = new AbortController();
    const going = t.runner.run({ op: 'compile', source: 'x' }, { signal: abort.signal });
    setTimeout(() => abort.abort());
    await expect(going).rejects.toBeInstanceOf(ToolAbortedError);
    t.world.compile = COMPILED;
    expect(await t.runner.run({ op: 'compile', source: 'x' })).toMatchObject({ op: 'compiled' });
    expect(t.workers.filter((w) => w.url.includes('compile')).map((w) => w.dead)).toEqual([true, false]);
    t.runner.dispose();
  });

  it('reports a crash, a forged answer and a compiler that broke', async () => {
    const t = setup({ ran: { type: 'ran', result: 'x' }, compile: { type: 'failed', error: 'secret' } });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await t.runner.run({ op: 'init' });
    await expect(t.runner.run(run)).rejects.toMatchObject({ kind: 'engine_crash' });
    await expect(t.runner.run({ op: 'compile', source: 'x' })).rejects.toMatchObject({ kind: 'engine_crash', message: 'The C# engine stopped. The next run starts a fresh one.' });
    t.world.ran = null;
    const going = t.runner.run(run, { onEvent: () => t.workers.at(-1)!.onerror!({ preventDefault: () => undefined }) });
    await expect(going).rejects.toMatchObject({ kind: 'engine_crash' });
    t.runner.dispose();
  });

  it.each([
    ['no SIMD in the browser', { simd: false }, 'not_supported'],
    ['a worker that refuses to start', { start: { type: 'failed', error: 'policy_missing' } }, 'load_failed'],
    ['a missing engine.json', { fetch: () => new Response('', { status: 404 }) }, 'load_failed'],
    ['a web page instead of engine.json', { fetch: () => new Response('<html>') }, 'load_failed'],
    ['a missing file', { fetch: (u: string) => (u.endsWith('r.wasm') ? new Response('', { status: 404 }) : undefined) }, 'load_failed'],
  ])('fails to load with %s', async (_n, over, kind) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const t = setup(over);
    await expect(t.runner.run({ op: 'init' })).rejects.toMatchObject({ kind });
    t.runner.dispose();
    log.mockRestore();
  });

  it('ends a worker that did not start, and does not hand it out again', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const t = setup();
    await t.runner.run({ op: 'init' });
    t.world.start = { type: 'failed', error: 'seal_failed' };
    await t.runner.run(run); // starts a spare, which fails
    await new Promise((r) => setTimeout(r, 20));
    expect(t.live()).toEqual(['compile.worker.js']);
    t.world.start = { type: 'ready' };
    expect(await t.runner.run(run)).toMatchObject({ op: 'done' });
    t.runner.dispose();
    log.mockRestore();
  });

  it('reports the files as loaded when only the compiler has to start again', async () => {
    const t = setup({ compile: null });
    await t.runner.run({ op: 'init' });
    const abort = new AbortController();
    const going = t.runner.run({ op: 'compile', source: 'x' }, { signal: abort.signal });
    setTimeout(() => abort.abort());
    await expect(going).rejects.toBeInstanceOf(ToolAbortedError);
    const progress: number[] = [];
    await t.runner.run({ op: 'init' }, { onProgress: (f) => progress.push(f) });
    expect(progress).toEqual([1]);
    t.runner.dispose();
  });

  it('refuses too much code, input or files before a worker sees them', async () => {
    const t = setup();
    await expect(t.runner.run({ op: 'compile', source: 'x'.repeat(300_000) })).rejects.toMatchObject({ kind: 'source_too_big' });
    await expect(t.runner.run({ ...run, stdin: 'x'.repeat(100_001) })).rejects.toMatchObject({ kind: 'input_too_big' });
    await expect(t.runner.run({ ...run, files: Array.from({ length: 1000 }, () => ({ name: 'a', data: new ArrayBuffer(0) })) })).rejects.toMatchObject({ kind: 'bad_files' });
    expect(t.workers).toEqual([]);
  });
});
