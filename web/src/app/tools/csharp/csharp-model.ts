import { SANDBOX_LIMITS } from '../../core/sandbox/sandbox-model';

/** Limits of the C# sandbox: the shared sandbox limits plus its own. The 512 MB of memory are written into the engine (web/csharp/scripts/build.mjs). */
export const LIMITS = {
  ...SANDBOX_LIMITS,
  /** Characters of the value of the last line. */
  maxValueChars: 10_000,
  /** Characters of an exception, its stack included. */
  maxErrorChars: 20_000,
  /** Compiler errors shown. */
  maxDiagnostics: 100,
} as const;

/** The engine itself failed. An error in the code is not a failure, it is a result. */
export const FAILURE_KINDS = ['source_too_big', 'input_too_big', 'bad_files', 'not_supported', 'load_failed', 'engine_crash', 'unexpected'] as const;
export type FailureKind = (typeof FAILURE_KINDS)[number];

/** The texts for each failure. The page shows these, never text from a worker. */
export const ERR: Readonly<Record<FailureKind, string>> = {
  source_too_big: 'This code is longer than 200 KB, which is the most the sandbox runs.',
  input_too_big: 'The input text is longer than 100,000 characters.',
  bad_files: 'The files do not fit the limits of the sandbox.',
  not_supported: 'This browser cannot run the C# sandbox: .NET needs newer WebAssembly features (SIMD and exception handling), which are missing or switched off here. Try a current version of Chrome, Edge, Firefox or Safari.',
  load_failed: 'The C# engine could not be loaded. Check your connection, then press Run again.',
  engine_crash: 'The C# engine stopped. The next run starts a fresh one.',
  unexpected: 'The code could not be run.',
};
