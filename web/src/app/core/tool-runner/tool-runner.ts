export interface RunOptions {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
  /** Extra messages a worker sends while it works (for example partial text). Ignored by runners without a worker. */
  onEvent?: (data: unknown) => void;
  /** Large buffers to hand over to the worker instead of copying them. They are unusable here afterwards. */
  transfer?: Transferable[];
}

/**
 * Port every tool talks to. Implementations may run inline or in a Web Worker;
 * callers cannot tell the difference.
 */
export interface ToolRunner<TIn, TOut> {
  run(input: TIn, options?: RunOptions): Promise<TOut>;
}

export class ToolAbortedError extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'ToolAbortedError';
  }
}

/** Failure raised by tool code. Its message is safe to show to the user. */
export class ToolError extends Error {
  constructor(
    message: string,
    /** What statistics record. List a new kind in core/stats/error-kind.ts. */
    readonly kind: string = 'tool_error',
    /** Optional extra text for the screen only (for example a field name from the file). It never goes to stats. */
    readonly detail?: string,
  ) {
    super(message);
    this.name = 'ToolError';
  }
}
