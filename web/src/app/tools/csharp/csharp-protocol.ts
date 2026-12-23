import { capped, count, parseOutFiles } from '../../core/sandbox/sandbox-protocol';
import { CSharpResult, Program, RunResult } from './csharp-job';
import { FAILURE_KINDS, FailureKind, LIMITS } from './csharp-model';

/** What the two workers answer, checked. The program can reach most of its worker, so its answers may be forged: only known fields with the right types and sizes are kept. */

type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields | null => (v && typeof v === 'object' ? (v as Fields) : null);

/** The compile worker's answer: a program, or the errors as text ("line 1, col 9: error CS1525: ..."). Null when it is neither. */
export function parseCompiled(data: unknown): Extract<CSharpResult, { op: 'compiled' | 'errors' }> | null {
  const d = fields(data);
  const r = fields(d?.['result']);
  if (d?.['type'] !== 'compiled' || !r) return null;
  if (r['ok'] === true) {
    const { dll, pdb } = d;
    if (!ArrayBuffer.isView(dll) || !ArrayBuffer.isView(pdb)) return null;
    const program: Program = { dll: dll as Uint8Array, pdb: pdb as Uint8Array, script: r['mode'] === 'script' };
    return { op: 'compiled', program };
  }
  const list = Array.isArray(r['diagnostics']) ? (r['diagnostics'] as unknown[]).slice(0, LIMITS.maxDiagnostics) : [];
  const lines = list.map(fields).filter((e) => e !== null).map((e) => `line ${count(e['line'], 1e9)}, col ${count(e['col'], 1e9)}: error ${capped(e['id'], 20) ?? ''}: ${capped(e['message'], 1000) ?? ''}`);
  return lines.length ? { op: 'errors', text: lines.join('\n') } : null;
}

const exitCode = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) && Math.abs(v) <= 2 ** 32 ? v : undefined);

/** The run worker's answer, or null when it is not a valid one. */
export function parseRun(data: unknown): RunResult | null {
  const d = fields(data);
  const truncated = d?.['truncated'] === true;
  if (d?.['type'] === 'ran') {
    const r = fields(d['result']);
    if (!r) return null;
    const error = capped(r['error'], LIMITS.maxErrorChars + 100);
    return { status: error === undefined ? 'ok' : 'error', error, value: capped(r['value'], LIMITS.maxValueChars + 100), exitCode: exitCode(r['exitCode']), truncated, ...parseOutFiles(d['files'], d['skipped']) };
  }
  if (d?.['type'] === 'ended') {
    const base = { truncated, ...parseOutFiles(d['files'], d['skipped']) };
    if (d['memory'] === true) return { status: 'memory', ...base };
    const error = capped(d['error'], LIMITS.maxErrorChars);
    return error === undefined ? { status: 'ok', exitCode: exitCode(d['exitCode']), ...base } : { status: 'ended', error, ...base };
  }
  return null;
}

/** Why a worker did not start, from its own message. */
export function startFailure(error: unknown): FailureKind {
  return String(error).includes('no_simd') ? 'not_supported' : 'load_failed';
}

export function failureKind(kind: unknown): FailureKind {
  return kind === 'worker_crash' ? 'engine_crash' : (FAILURE_KINDS as readonly unknown[]).includes(kind) ? (kind as FailureKind) : 'unexpected';
}

/** The error type in statistics, from a fixed list (never text from a worker or the code). */
export type StatsError = 'compile_error' | 'csharp_error' | 'timeout' | 'memory_limit' | 'engine_crash' | 'load_failed' | 'not_supported';
export function statsError(kind: FailureKind): StatsError {
  return kind === 'load_failed' || kind === 'not_supported' ? kind : 'engine_crash';
}
