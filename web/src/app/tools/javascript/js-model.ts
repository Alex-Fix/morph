import { SANDBOX_LIMITS } from '../../core/sandbox/sandbox-model';

/** Limits of the JavaScript sandbox: the shared sandbox limits plus the engine's own. Checked in the page and again in the worker. */
export const LIMITS = {
  ...SANDBOX_LIMITS,
  /** Characters of the value of the last expression. */
  maxValueChars: 10_000,
  /** Characters of an error and its stack shown. */
  maxErrorChars: 20_000,
  /** Memory QuickJS may allocate in one run. */
  memoryBytes: 256 * 1024 * 1024,
  /** Extra room while the sandbox formats an error after the code ran out of memory. */
  reportMemoryBytes: 32 * 1024 * 1024,
  /** The interpreter's stack. It must stay well below the real stack of the browser's wasm engine (see the design note). */
  stackBytes: 256 * 1024,
  /** Active timers (setTimeout and setInterval together). */
  maxTimers: 10_000,
  /** Shortest interval of setInterval. */
  minIntervalMs: 4,
  /** The page terminates the worker this long after the time limit, when the engine did not stop by itself (long native work). */
  hardStopGraceMs: 3_000,
  /**
   * The engine's whole WebAssembly memory can never grow past this. QuickJS's own limit above does not see the
   * allocator's waste: without this cap, filling an array to the limit grew the wasm memory to 2 GB in Node.
   */
  maxWasmBytes: 512 * 1024 * 1024,
  /** When the wasm memory has grown past this, the next run starts a fresh worker, to give the memory back (wasm memory never shrinks). */
  restartWasmBytes: 384 * 1024 * 1024,
} as const;

/** The memory the engine runs in: 16 MB to start, at most LIMITS.maxWasmBytes. An allocation beyond it fails as "out of memory" in the code. */
export function newWasmMemory(): WebAssembly.Memory {
  return new WebAssembly.Memory({ initial: (16 * 1024 * 1024) / 65_536, maximum: LIMITS.maxWasmBytes / 65_536 });
}

export type RunStatus = 'ok' | 'error' | 'timeout';

/** A file the code saved with files.write(), as the worker hands it back (the page re-checks it and wraps it in a Blob). */
export interface WrittenFile { name: string; data: ArrayBuffer }

export interface RunResult {
  status: RunStatus;
  /** The error and its (trimmed) stack, when the code threw and nothing caught it. */
  error?: string;
  /** The value of the last expression, formatted; absent when it is undefined, or when the code ran as a module. */
  value?: string;
  /** The code ran as a module (top-level await, import or export). */
  module: boolean;
  /** The error came from an import, which the sandbox does not offer. */
  importFailed: boolean;
  /** The code ran out of the sandbox's memory. */
  memory: boolean;
  /** The worker dropped output beyond the limit. */
  truncated: boolean;
  files: WrittenFile[];
  /** files.write() calls refused by the limits. */
  skippedFiles: number;
  ms: number;
  /** The engine could not be cleaned up (or its memory grew large): the page starts a fresh worker for the next run. */
  restart: boolean;
}

/** The failure kinds a worker may report. Anything else is treated as unexpected. */
export const FAILURE_KINDS = ['source_too_big', 'input_too_big', 'bad_files', 'bad_job', 'engine_crash', 'load_failed'] as const;
export type FailureKind = (typeof FAILURE_KINDS)[number];

export class JsError extends Error {
  constructor(message: string, readonly kind: FailureKind) {
    super(message);
    this.name = 'JsError';
  }
}

/** The texts for each failure. The page shows these, never text from the worker. */
export const ERR: Readonly<Record<FailureKind | 'worker_crash' | 'unexpected', string>> = {
  source_too_big: 'This code is longer than 200 KB, which is the most the sandbox runs.',
  input_too_big: 'The input text is longer than 100,000 characters.',
  bad_files: 'The files do not fit the limits of the sandbox.',
  bad_job: 'The code could not be run.',
  engine_crash: 'The JavaScript engine stopped. The next run starts a fresh one.',
  load_failed: 'The JavaScript engine could not be loaded.',
  worker_crash: 'The JavaScript engine stopped. The next run starts a fresh one.',
  unexpected: 'The code could not be run.',
};
