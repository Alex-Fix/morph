import { parseCsv } from '../../csv/domain/csv-parse';

export class DocsError extends Error {}

export const MAX_TEXT = 2_000_000;

type Row = Record<string, unknown>;

function guard(text: string) {
  if (text.length > MAX_TEXT) throw new DocsError(`That is too large for this page (limit ${MAX_TEXT.toLocaleString('en')} characters).`);
  if (text.trim() === '') throw new DocsError('Paste or type something to convert.');
}

/** Unique, non-empty header names: blanks become column_N and repeats get a numeric suffix. */
export function cleanHeaders(headers: readonly string[]): string[] {
  const seen = new Set<string>();
  return headers.map((h, i) => {
    const base = h.trim() === '' ? `column_${i + 1}` : h;
    let name = base;
    for (let n = 2; seen.has(name); n++) name = `${base}_${n}`;
    seen.add(name);
    return name;
  });
}

function typed(v: string): unknown {
  if (v === '') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(v) && Number.isSafeInteger(Number(v)) === Number.isInteger(Number(v))) {
    const n = Number(v);
    // Keep long digit strings (ids, phone numbers) as text so no digits are lost.
    if (Number.isFinite(n) && String(n) === v.replace(/^-0$/, '0')) return n;
  }
  return v;
}

export function csvToJson(text: string, detectTypes: boolean): string {
  guard(text);
  let parsed;
  try {
    parsed = parseCsv({ text });
  } catch (e) {
    throw new DocsError(e instanceof Error ? e.message : 'This is not valid CSV.');
  }
  const headers = cleanHeaders(parsed.headers);
  const rows: Row[] = parsed.rows.map((r) => {
    const o: Row = Object.create(null) as Row;
    headers.forEach((h, i) => { o[h] = detectTypes ? typed(r[i] ?? '') : (r[i] ?? ''); });
    return o;
  });
  return JSON.stringify(rows, null, 2);
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function jsonToCsv(text: string): string {
  guard(text);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new DocsError(e instanceof Error ? e.message : 'This is not valid JSON.');
  }
  if (!Array.isArray(data)) data = [data];
  const list = data as unknown[];
  if (list.length === 0) return '';
  if (list.every((x) => Array.isArray(x))) {
    return (list as unknown[][]).map((r) => r.map(cell).join(',')).join('\n');
  }
  if (!list.every((x) => x !== null && typeof x === 'object' && !Array.isArray(x))) {
    throw new DocsError('Use a list of objects, like [{"a":1},{"a":2}], or a list of lists.');
  }
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const o of list as Row[]) for (const k of Object.keys(o)) if (!seen.has(k)) { seen.add(k); keys.push(k); }
  const lines = [keys.map(cell).join(',')];
  for (const o of list as Row[]) lines.push(keys.map((k) => cell(Object.hasOwn(o, k) ? o[k] : undefined)).join(','));
  return lines.join('\n');
}
