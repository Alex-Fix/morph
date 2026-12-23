import { DataFile, OutFile } from '../../core/sandbox/sandbox-model';
import { capped, count, isArrayBuffer, parseOutFiles } from '../../core/sandbox/sandbox-protocol';
import { TIME_LIMITS } from '../../core/sandbox/time-limit';
import { JsJob } from './js-job';
import { ERR, FAILURE_KINDS, FailureKind, LIMITS, RunStatus } from './js-model';

/**
 * Both ends of the worker messages, checked strictly. The worker checks each job; the page checks every result and
 * failure, keeps only known fields with the right types and sizes, and shows its own texts, never the worker's.
 */

const LIMIT_MS = new Set<number>(TIME_LIMITS.map((l) => l.seconds * 1000));
/** Worker side: a job from the page, or null when it does not have the expected shape. */
export function parseJob(data: unknown): JsJob | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d['op'] === 'init') return { op: 'init' };
  if (d['op'] !== 'run') return null;
  const { source, stdin, files, limitMs } = d;
  if (typeof source !== 'string' || typeof stdin !== 'string' || typeof limitMs !== 'number' || !LIMIT_MS.has(limitMs) || !Array.isArray(files)) return null;
  const list: DataFile[] = [];
  for (const f of files as unknown[]) {
    if (!f || typeof f !== 'object') return null;
    const { name, data: bytes } = f as Record<string, unknown>;
    if (typeof name !== 'string' || !isArrayBuffer(bytes)) return null;
    list.push({ name, data: bytes });
  }
  return { op: 'run', source, stdin, files: list, limitMs };
}

/** The run result as the page uses it: files are Blobs the page made itself. */
export interface PageResult {
  status: RunStatus;
  error?: string;
  value?: string;
  module: boolean;
  unfinished: boolean;
  importFailed: boolean;
  memory: boolean;
  truncated: boolean;
  files: OutFile[];
  skippedFiles: number;
  ms: number;
  restart: boolean;
}

const STATUSES: readonly RunStatus[] = ['ok', 'error', 'timeout'];
/** Page side: the worker's answer to a run, or null when it is not a valid one (the page then treats the engine as broken). */
export function parseRunResult(data: unknown): PageResult | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d['op'] !== 'done' || !d['result'] || typeof d['result'] !== 'object') return null;
  const r = d['result'] as Record<string, unknown>;
  if (!STATUSES.includes(r['status'] as RunStatus)) return null;
  const status = r['status'] as RunStatus;
  return {
    status,
    error: status === 'error' ? capped(r['error'], LIMITS.maxErrorChars + 100) : undefined,
    value: capped(r['value'], LIMITS.maxValueChars + 100),
    module: r['module'] === true,
    unfinished: r['unfinished'] === true,
    importFailed: r['importFailed'] === true,
    memory: r['memory'] === true,
    truncated: r['truncated'] === true,
    ...parseOutFiles(r['files'], r['skippedFiles']),
    ms: count(r['ms'], 24 * 3600 * 1000),
    restart: r['restart'] === true,
  };
}

/** Page side: the answer to `init`. */
export function isReady(data: unknown): boolean {
  return !!data && typeof data === 'object' && (data as Record<string, unknown>)['op'] === 'ready';
}

/** The failure kind the page acts on: one of the known kinds, `worker_crash` from the runner itself, else `unexpected`. */
export function failureKind(kind: unknown): FailureKind | 'worker_crash' | 'unexpected' {
  if (kind === 'worker_crash') return kind;
  return typeof kind === 'string' && (FAILURE_KINDS as readonly string[]).includes(kind) ? (kind as FailureKind) : 'unexpected';
}

/** The page's own text for a failure. */
export function failureMessage(kind: FailureKind | 'worker_crash' | 'unexpected'): string {
  return ERR[kind];
}

/** After these the worker is not used again: the next run starts a fresh one. */
export function needsFreshWorker(kind: FailureKind | 'worker_crash' | 'unexpected'): boolean {
  return kind === 'engine_crash' || kind === 'worker_crash' || kind === 'load_failed' || kind === 'unexpected' || kind === 'bad_job';
}

/** The error type in statistics, from a fixed list (never text from the worker or the code). */
export type StatsError = 'js_error' | 'timeout' | 'memory_limit' | 'engine_crash' | 'worker_crash' | 'load_failed';
export function statsError(kind: FailureKind | 'worker_crash' | 'unexpected'): StatsError {
  return kind === 'load_failed' ? 'load_failed' : kind === 'worker_crash' ? 'worker_crash' : 'engine_crash';
}
