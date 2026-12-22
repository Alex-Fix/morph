/**
 * The parts of a code sandbox that do not depend on the language: limits on code, input, output and files, the
 * output streams and the events a sandbox worker sends while it runs. Each sandbox tool checks these in the page and
 * again in its worker, and adds its own limits on top.
 */
export const SANDBOX_LIMITS = {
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
} as const;

export type Stream = 'out' | 'err';

/** A chunk of output as the worker sends it. */
export interface OutputEvent { type: 'output'; stream: Stream; text: string }
/** The worker says what it is doing: loading the runtime, or running the code (the time limit starts then). */
export interface PhaseEvent { type: 'phase'; phase: 'loading' | 'running' }
export type WorkerEvent = OutputEvent | PhaseEvent;

/** A file handed to the code in /data. */
export interface DataFile { name: string; data: ArrayBuffer }

/** A file the code left in /out. */
export interface OutFile { name: string; blob: Blob }

export const utf8Length = (s: string): number => new TextEncoder().encode(s).length;
