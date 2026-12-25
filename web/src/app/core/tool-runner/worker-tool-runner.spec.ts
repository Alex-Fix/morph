import { describe, expect, it } from 'vitest';
import { ToolAbortedError, ToolError } from './tool-runner';
import { WorkerToolRunner } from './worker-tool-runner';

class FakeWorker extends EventTarget {
  terminated = false;
  constructor(private readonly reply: (id: number, input: number, w: FakeWorker) => void) { super(); }
  postMessage(msg: { id: number; input: number }) { queueMicrotask(() => this.reply(msg.id, msg.input, this)); }
  terminate() { this.terminated = true; }
  emit(data: unknown) { this.dispatchEvent(new MessageEvent('message', { data })); }
}

describe('WorkerToolRunner', () => {
  it('resolves with the worker result and reports progress', async () => {
    const fractions: number[] = [];
    const runner = new WorkerToolRunner<number, number>(() =>
      new FakeWorker((id, input, w) => { w.emit({ id, type: 'progress', fraction: 0.5 }); w.emit({ id, type: 'result', output: input * 2 }); }) as unknown as Worker);
    expect(await runner.run(21, { onProgress: (f) => fractions.push(f) })).toBe(42);
    expect(fractions).toEqual([0.5]);
  });

  it('rejects with ToolError when the worker reports an error', async () => {
    const runner = new WorkerToolRunner<number, number>(() =>
      new FakeWorker((id, _i, w) => w.emit({ id, type: 'error', kind: 'invalid_json', message: 'bad' })) as unknown as Worker);
    await expect(runner.run(1)).rejects.toBeInstanceOf(ToolError);
  });

  it('passes extra events and transfers buffers to the worker', async () => {
    const events: unknown[] = [];
    let transferred: unknown;
    const runner = new WorkerToolRunner<number, number>(() => {
      const w = new FakeWorker((id, input, self) => { self.emit({ id, type: 'event', data: { text: 'hi' } }); self.emit({ id, type: 'result', output: input }); });
      const post = w.postMessage.bind(w);
      w.postMessage = ((msg: { id: number; input: number }, t?: unknown) => { transferred = t; post(msg); }) as typeof w.postMessage;
      return w as unknown as Worker;
    });
    const buf = new ArrayBuffer(8);
    expect(await runner.run(7, { onEvent: (e) => events.push(e), transfer: [buf] })).toBe(7);
    expect(events).toEqual([{ text: 'hi' }]);
    expect(transferred).toEqual([buf]);
  });

  it('tells a worker that failed from one whose script did not arrive, and starts a new one afterwards', async () => {
    const made: FakeWorker[] = [];
    const replies: ((id: number, w: FakeWorker) => void)[] = [
      (_id, w) => w.dispatchEvent(new ErrorEvent('error', { message: 'x' })),
      (_id, w) => w.dispatchEvent(new Event('error')),
      (id, w) => w.emit({ id, type: 'result', output: 5 }),
    ];
    const runner = new WorkerToolRunner<number, number>(() => { const reply = replies[made.length]; const w = new FakeWorker((id, _i, self) => reply(id, self)); made.push(w); return w as unknown as Worker; });
    await expect(runner.run(1)).rejects.toMatchObject({ kind: 'worker_crash' });
    await expect(runner.run(1)).rejects.toMatchObject({ kind: 'load_failed' });
    expect(await runner.run(1)).toBe(5);
    expect(made.map((w) => w.terminated)).toEqual([true, true, false]);
  });

  it('terminates the worker on abort', async () => {
    let worker!: FakeWorker;
    const runner = new WorkerToolRunner<number, number>(() => (worker = new FakeWorker(() => undefined)) as unknown as Worker);
    const ac = new AbortController();
    const p = runner.run(1, { signal: ac.signal });
    ac.abort();
    await expect(p).rejects.toBeInstanceOf(ToolAbortedError);
    expect(worker.terminated).toBe(true);
  });
});
