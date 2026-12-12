export interface RunOptions {
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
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
    readonly kind: string = 'tool_error',
  ) {
    super(message);
    this.name = 'ToolError';
  }
}
