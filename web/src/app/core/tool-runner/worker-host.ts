import './worker-revision';
import { WorkerRequest, WorkerResponse } from './worker-protocol';

/** Call from a tool's `*.worker.ts` to expose a handler through the worker protocol. */
export function serveTool<TIn, TOut>(
  handler: (input: TIn, progress: (fraction: number) => void, emit: (data: unknown) => void) => TOut | Promise<TOut>,
): void {
  addEventListener('message', async (ev: MessageEvent<WorkerRequest<TIn>>) => {
    const { id, input } = ev.data;
    const post = (msg: WorkerResponse<TOut>) => postMessage(msg);
    try {
      const output = await handler(input, (fraction) => post({ id, type: 'progress', fraction }), (data) => post({ id, type: 'event', data }));
      post({ id, type: 'result', output });
    } catch (e) {
      const kind = e instanceof Error && 'kind' in e ? String((e as { kind: unknown }).kind) : 'unexpected';
      const detail = e instanceof Error && 'detail' in e && typeof (e as { detail: unknown }).detail === 'string' ? (e as { detail: string }).detail : undefined;
      post({ id, type: 'error', kind, detail, message: e instanceof Error ? e.message : 'Unexpected error' });
    }
  });
}
