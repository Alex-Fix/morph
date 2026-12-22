import { OutFile, SANDBOX_LIMITS } from '../../core/sandbox/sandbox-model';

/** Limits of the Python sandbox: the shared sandbox limits plus Python's own. Everything here is checked in the page and again in the worker. */
export const LIMITS = {
  ...SANDBOX_LIMITS,
  /** Characters of the repr of the last expression. */
  maxValueChars: 10_000,
  /** Characters of a traceback shown. */
  maxErrorChars: 20_000,
} as const;

export type RunStatus = 'ok' | 'error' | 'exit';

export interface RunResult {
  status: RunStatus;
  /** The (trimmed) traceback when the code raised an error. */
  error?: string;
  /** The repr of the value of a last expression, when it is not None. */
  value?: string;
  /** The exit code of sys.exit(). */
  exitCode?: number;
  /** The worker dropped output beyond the limit. */
  truncated: boolean;
  files: OutFile[];
  /** Files left in /out that were not handed back (too many or too big). */
  skippedFiles: number;
  ms: number;
  /** The reset after the run found tampering it could not fully undo: the page starts a fresh worker for the next run. */
  restart?: boolean;
}

export class PythonError extends Error {
  constructor(message: string, readonly kind: string) {
    super(message);
    this.name = 'PythonError';
  }
}
