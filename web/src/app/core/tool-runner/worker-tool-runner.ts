import { RunOptions, ToolAbortedError, ToolError, ToolRunner } from './tool-runner';
import { WorkerRequest, WorkerResponse } from './worker-protocol';

/** Runs each job in a Web Worker. Cancelling terminates the worker; a new one starts on the next run. */
export class WorkerToolRunner<TIn, TOut> implements ToolRunner<TIn, TOut> {
  private worker?: Worker;
  private nextId = 1;

  constructor(private readonly createWorker: () => Worker) {}

  run(input: TIn, options: RunOptions = {}): Promise<TOut> {
    const { signal, onProgress, onEvent, transfer } = options;
    if (signal?.aborted) return Promise.reject(new ToolAbortedError());

    const worker = (this.worker ??= this.createWorker());
    const id = this.nextId++;

    return new Promise<TOut>((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        signal?.removeEventListener('abort', onAbort);
      };
      const onMessage = (ev: MessageEvent<WorkerResponse<TOut>>) => {
        const msg = ev.data;
        if (msg.id !== id) return;
        if (msg.type === 'progress') return onProgress?.(msg.fraction);
        if (msg.type === 'event') return onEvent?.(msg.data);
        cleanup();
        if (msg.type === 'result') resolve(msg.output);
        else reject(new ToolError(msg.message, msg.kind, msg.detail));
      };
      const onError = (ev: Event) => {
        cleanup();
        this.dispose();
        // A script that throws gives an ErrorEvent. A plain event means that the script did not arrive: offline, or refused.
        reject(new ToolError('The tool stopped unexpectedly.', ev instanceof ErrorEvent ? 'worker_crash' : 'load_failed'));
      };
      const onAbort = () => {
        cleanup();
        this.dispose();
        reject(new ToolAbortedError());
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      signal?.addEventListener('abort', onAbort, { once: true });
      worker.postMessage({ id, input } satisfies WorkerRequest<TIn>, transfer ?? []);
    });
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = undefined;
  }
}
