/** Pure, immutable edits on a table. Every function returns a new table and leaves its input alone, so undo is just keeping the old one. */
export interface Table { headers: string[]; rows: string[][] }

export const MAX_EDIT_CELLS = 2_000_000;
export type CaseMode = 'upper' | 'lower' | 'title';

const width = (t: Table) => t.headers.length;
const inRange = (i: number, n: number) => Number.isInteger(i) && i >= 0 && i < n;

/** Rows can come out ragged from a file; this makes every row exactly as wide as the widest row. */
export function normalize(t: Table): Table {
  // A row longer than the header is not cut: the header grows so no data is lost.
  const w = t.rows.reduce((m, r) => Math.max(m, r.length), t.headers.length);
  const headers = w === t.headers.length ? t.headers : [...t.headers, ...Array.from({ length: w - t.headers.length }, (_, i) => `Column ${t.headers.length + i + 1}`)];
  return { headers, rows: t.rows.map((r) => (r.length === w ? r : Array.from({ length: w }, (_, i) => r[i] ?? ''))) };
}

export function setCell(t: Table, row: number, col: number, value: string): Table {
  if (!inRange(row, t.rows.length) || !inRange(col, width(t)) || t.rows[row][col] === value) return t;
  const rows = t.rows.slice();
  const r = rows[row].slice();
  r[col] = value;
  rows[row] = r;
  return { ...t, rows };
}

export function renameColumn(t: Table, col: number, name: string): Table {
  if (!inRange(col, width(t)) || t.headers[col] === name) return t;
  const headers = t.headers.slice();
  headers[col] = name;
  return { ...t, headers };
}

/** Inserts an empty row so it ends up at index `at` (0 = first, rows.length = last). */
export function insertRow(t: Table, at: number): Table {
  const i = Math.max(0, Math.min(at, t.rows.length));
  const rows = t.rows.slice();
  rows.splice(i, 0, Array(width(t)).fill(''));
  return { ...t, rows };
}

export function duplicateRow(t: Table, row: number): Table {
  if (!inRange(row, t.rows.length)) return t;
  const rows = t.rows.slice();
  rows.splice(row + 1, 0, t.rows[row].slice());
  return { ...t, rows };
}

export function deleteRow(t: Table, row: number): Table {
  if (!inRange(row, t.rows.length)) return t;
  return { ...t, rows: t.rows.filter((_, i) => i !== row) };
}

export function insertColumn(t: Table, at: number, name: string): Table {
  const i = Math.max(0, Math.min(at, width(t)));
  const headers = t.headers.slice();
  headers.splice(i, 0, name);
  return { headers, rows: t.rows.map((r) => { const c = r.slice(); c.splice(i, 0, ''); return c; }) };
}

/** The last column cannot be deleted: a table with no columns cannot be saved or shown. */
export function deleteColumn(t: Table, col: number): Table {
  if (!inRange(col, width(t)) || width(t) <= 1) return t;
  return { headers: t.headers.filter((_, i) => i !== col), rows: t.rows.map((r) => r.filter((_, i) => i !== col)) };
}

export function moveColumn(t: Table, col: number, to: number): Table {
  if (!inRange(col, width(t)) || !inRange(to, width(t)) || col === to) return t;
  const order = t.headers.map((_, i) => i);
  order.splice(to, 0, order.splice(col, 1)[0]);
  return { headers: order.map((i) => t.headers[i]), rows: t.rows.map((r) => order.map((i) => r[i])) };
}

function titleCase(s: string): string {
  return s.toLowerCase().replace(/(^|[\s\-_/("“\[])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}

/** Applies a text cleanup to every cell of one column. Returns the new table and how many cells changed. */
export function mapColumn(t: Table, col: number, fn: (v: string) => string): { table: Table; changed: number } {
  if (!inRange(col, width(t))) return { table: t, changed: 0 };
  let changed = 0;
  const rows = t.rows.map((r) => {
    const v = fn(r[col]);
    if (v === r[col]) return r;
    changed++;
    const c = r.slice();
    c[col] = v;
    return c;
  });
  return { table: changed ? { ...t, rows } : t, changed };
}

export const trimColumn = (t: Table, col: number) => mapColumn(t, col, (v) => v.trim().replace(/[ \t]+/g, ' '));
export const caseColumn = (t: Table, col: number, mode: CaseMode) =>
  mapColumn(t, col, (v) => (mode === 'upper' ? v.toUpperCase() : mode === 'lower' ? v.toLowerCase() : titleCase(v)));
export const fillEmpty = (t: Table, col: number, value: string) => mapColumn(t, col, (v) => (v.trim() === '' ? value : v));

/** Removes rows identical to an earlier row. Returns the new table and how many were removed. */
export function removeDuplicateRows(t: Table): { table: Table; removed: number } {
  const seen = new Set<string>();
  const rows = t.rows.filter((r) => {
    const key = JSON.stringify(r);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const removed = t.rows.length - rows.length;
  return { table: removed ? { ...t, rows } : t, removed };
}

export interface FindOptions { regex: boolean; matchCase: boolean }

export class FindError extends Error {}

function matcher(find: string, o: FindOptions): RegExp {
  if (find === '') throw new FindError('Type what to find.');
  const source = o.regex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const flags = o.matchCase ? 'g' : 'gi';
  // Unicode mode is stricter about escapes; fall back to the classic rules so common patterns such as \- still work.
  for (const extra of ['u', '']) {
    try { return new RegExp(source, flags + extra); } catch { /* try the next mode */ }
  }
  throw new FindError('That pattern is not valid.');
}

/** Counts cells that contain a match. */
export function countMatches(t: Table, find: string, o: FindOptions): number {
  const rx = matcher(find, o);
  let n = 0;
  for (const r of t.rows) for (const c of r) { rx.lastIndex = 0; if (rx.test(c)) n++; }
  return n;
}

/** Replaces in all cells (not in the header). With regex on, `$1`-style references work. */
export function replaceAll(t: Table, find: string, replacement: string, o: FindOptions): { table: Table; cells: number } {
  const rx = matcher(find, o);
  const rep = o.regex ? replacement : replacement.replace(/\$/g, '$$$$');
  let cells = 0;
  const rows = t.rows.map((r) => {
    let out: string[] | null = null;
    r.forEach((c, i) => {
      const v = c.replace(rx, rep);
      if (v !== c) { out ??= r.slice(); out[i] = v; cells++; }
    });
    return out ?? r;
  });
  return { table: cells ? { ...t, rows } : t, cells };
}

export type ExportFormat = 'csv' | 'tsv' | 'json';
export interface ExportOptions { format: ExportFormat; delimiter: ',' | ';' | '|'; newline: '\n' | '\r\n'; protectFormulas?: boolean }

const FORMULA = /^[=+\-@\t\r]/;

/** Cells a spreadsheet could run as a formula when the file is opened. */
export function countFormulaCells(t: Table): number {
  let n = 0;
  for (const r of t.rows) for (const c of r) if (FORMULA.test(c)) n++;
  for (const h of t.headers) if (FORMULA.test(h)) n++;
  return n;
}

function quote(v: string, delim: string): string {
  return /["\r\n]/.test(v) || v.includes(delim) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function serialize(t: Table, o: ExportOptions): string {
  if (o.format === 'json') {
    const keys = uniqueKeys(t.headers);
    return JSON.stringify(t.rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? '']))), null, 2);
  }
  const delim = o.format === 'tsv' ? '\t' : o.delimiter;
  const safe = (v: string) => (o.protectFormulas && FORMULA.test(v) ? `'${v}` : v);
  const line = (r: string[]) => r.map((v) => quote(safe(v), delim)).join(delim);
  return [t.headers, ...t.rows].map(line).join(o.newline) + o.newline;
}

/** JSON objects need distinct, non-empty keys. */
export function uniqueKeys(headers: string[]): string[] {
  const used = new Set<string>();
  return headers.map((h, i) => {
    const base = h.trim() || `column${i + 1}`;
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
    used.add(key);
    return key;
  });
}

/** Undo and redo over immutable snapshots. Old snapshots share most of their rows, so keeping many is cheap. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(private limit = 100) {}

  /** Lets big tables keep fewer snapshots, so memory stays bounded. */
  setLimit(n: number): void {
    this.limit = Math.max(1, n);
    while (this.past.length > this.limit) this.past.shift();
  }

  /** Records the state from before a change. */
  push(before: T): void {
    this.past.push(before);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  undo(current: T): T | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(current);
    return prev;
  }
  redo(current: T): T | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(current);
    return next;
  }
  clear(): void { this.past = []; this.future = []; }
}
