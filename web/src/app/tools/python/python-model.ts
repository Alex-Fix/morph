/** Limits of the Python sandbox. Everything here is checked in the page and again in the worker. */
export const LIMITS = {
  /** Bytes of source code (UTF-8). */
  maxSourceBytes: 200_000,
  /** Characters of output kept (the rest is dropped and a notice says so). */
  maxOutputChars: 1_000_000,
  /** Output segments (runs of one stream) kept; a program that alternates stdout and stderr cannot make the page slow. */
  maxOutputSegments: 5_000,
  /** Characters of stdin text. */
  maxStdinChars: 100_000,
  /** Files loaded into /data. */
  maxInputFiles: 20,
  maxInputFileBytes: 16 * 1024 * 1024,
  maxInputTotalBytes: 32 * 1024 * 1024,
  /** Files written to /out that are handed back. */
  maxOutputFiles: 20,
  maxOutputFileBytes: 16 * 1024 * 1024,
  maxOutputTotalBytes: 32 * 1024 * 1024,
  /** Characters of the repr of the last expression. */
  maxValueChars: 10_000,
  /** Characters of a traceback shown. */
  maxErrorChars: 20_000,
} as const;

export type Stream = 'out' | 'err';

/** A chunk of output as the worker sends it. */
export interface OutputEvent { type: 'output'; stream: Stream; text: string }
/** The worker says what it is doing: loading the runtime, or running the code (the time limit starts then). */
export interface PhaseEvent { type: 'phase'; phase: 'loading' | 'running' }
export type WorkerEvent = OutputEvent | PhaseEvent;

/** A file the code left in /out. */
export interface OutFile { name: string; blob: Blob }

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

export const utf8Length = (s: string): number => new TextEncoder().encode(s).length;
