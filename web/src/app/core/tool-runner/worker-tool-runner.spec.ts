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
