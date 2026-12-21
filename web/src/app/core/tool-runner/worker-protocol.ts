export type WorkerRequest<TIn> = { id: number; input: TIn };

export type WorkerResponse<TOut> =
  | { id: number; type: 'progress'; fraction: number }
  | { id: number; type: 'event'; data: unknown }
  | { id: number; type: 'result'; output: TOut }
  | { id: number; type: 'error'; message: string; kind: string; detail?: string };
