import { RunOptions, ToolAbortedError, ToolRunner } from './tool-runner';

/** Runs on the main thread. For trivial tools and for tests. */
export class InlineToolRunner<TIn, TOut> implements ToolRunner<TIn, TOut> {
  constructor(private readonly fn: (input: TIn) => TOut | Promise<TOut>) {}

  async run(input: TIn, options: RunOptions = {}): Promise<TOut> {
    if (options.signal?.aborted) throw new ToolAbortedError();
    return this.fn(input);
  }
}
