import { Cell, SheetData } from './sheet-model';

/** Turning a sheet into CSV or JSON text. Pure: no Angular, no DOM. */

export interface CsvOptions {
  delimiter: ',' | ';' | '\t' | '|';
  /** `needed`: quote only cells that need it. `all`: quote every cell. */
  quote: 'needed' | 'all';
  eol: 'lf' | 'crlf';
  /** A UTF-8 byte order mark in the file, so Excel opens it as UTF-8. Added by the caller when it makes the file (see `BOM`). */
  bom: boolean;
  /** Prefix text cells that start with = + - @ (or a tab or carriage return) with a single quote, so a spreadsheet cannot run them as formulas. */
  protect: boolean;
}

export interface JsonOptions {
  /** `objects`: the first row names the keys. `arrays`: every row is an array. */
  shape: 'objects' | 'arrays';
  /** One row per line (else everything on one line). */
  pretty: boolean;
}

export const BOM = '﻿';

export const DEFAULT_CSV: CsvOptions = { delimiter: ',', quote: 'needed', eol: 'lf', bom: false, protect: false };
export const DEFAULT_JSON: JsonOptions = { shape: 'objects', pretty: true };

/**
 * A number as text without binary noise (0.1 + 0.2 is 0.3, not 0.30000000000000004): rounded to 15 significant digits, the most a
 * double keeps exactly. Very large and very small values keep JavaScript's exponent form (1e+21, 1e-7).
 */
export function numberText(n: number): string {
  return Number.isFinite(n) ? String(Number(n.toPrecision(15))) : String(n);
}

/** The text of one cell: empty is empty, booleans are TRUE/FALSE, numbers have no thousands separators. */
export function cellText(c: Cell): string {
  if (c === null) return '';
  if (typeof c === 'boolean') return c ? 'TRUE' : 'FALSE';
  return typeof c === 'number' ? numberText(c) : c;
}

/** `A`, `B`, ... `Z`, `AA`... for a zero-based index. */
export function columnName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const FORMULA_START = /^[=+\-@\t\r]/;

/** Spreadsheet formula injection: a text cell that starts with one of these may be run as a formula when the CSV is opened. */
export function protectCell(s: string): string {
  return FORMULA_START.test(s) ? `'${s}` : s;
}

export function toCsv(data: SheetData, o: CsvOptions): string {
  const eol = o.eol === 'crlf' ? '\r\n' : '\n';
  const width = Math.max(1, data.width);
  const needsQuote = new RegExp(`[${o.delimiter === '\t' ? '\\t' : o.delimiter === '|' ? '\\|' : o.delimiter}"\\r\\n]|^[ \\t]|[ \\t]$`);
  const out: string[] = [];
  for (const row of data.rows) {
    const cells: string[] = [];
    for (let i = 0; i < width; i++) {
      const c = i < row.length ? row[i] : null;
      let s = cellText(c);
      if (o.protect && typeof c === 'string') s = protectCell(s);
      if (o.quote === 'all' || needsQuote.test(s) || (s === '' && width === 1)) s = `"${s.replace(/"/g, '""')}"`;
      cells.push(s);
    }
    out.push(cells.join(o.delimiter));
  }
  return out.length === 0 ? '' : out.join(eol) + eol;
}

/** Keys from a header row: empty cells become `column_N`, repeated names get `_2`, `_3`... */
export function headerKeys(header: readonly Cell[], width: number): string[] {
  const used = new Set<string>();
  const keys: string[] = [];
  for (let i = 0; i < width; i++) {
    const raw = i < header.length ? cellText(header[i]).trim() : '';
    const base = raw === '' ? `column_${i + 1}` : raw;
    let key = base;
    for (let n = 2; used.has(key); n++) key = `${base}_${n}`;
    used.add(key);
    keys.push(key);
  }
  return keys;
}

const jsonValue = (c: Cell): string => (c === null ? 'null' : typeof c === 'number' && !Number.isFinite(c) ? 'null' : JSON.stringify(c));

/** JSON built by hand so the key order is the column order (a JS object would move keys like "2" to the front). */
export function toJson(data: SheetData, o: JsonOptions): string {
  const lines: string[] = [];
  const width = data.width;
  if (o.shape === 'arrays') {
    for (const row of data.rows) {
      const parts: string[] = [];
      for (let i = 0; i < width; i++) parts.push(jsonValue(i < row.length ? row[i] : null));
      lines.push(`[${parts.join(o.pretty ? ', ' : ',')}]`);
    }
  } else if (data.rows.length > 0) {
    const keys = headerKeys(data.rows[0], width).map((k) => JSON.stringify(k));
    for (let r = 1; r < data.rows.length; r++) {
      const row = data.rows[r];
      const parts: string[] = [];
      for (let i = 0; i < width; i++) parts.push(`${keys[i]}${o.pretty ? ': ' : ':'}${jsonValue(i < row.length ? row[i] : null)}`);
      lines.push(`{${parts.join(o.pretty ? ', ' : ',')}}`);
    }
  }
  if (lines.length === 0) return '[]';
  return o.pretty ? `[\n  ${lines.join(',\n  ')}\n]` : `[${lines.join(',')}]`;
}

export interface Preview { rows: string[][]; columns: string[]; totalRows: number; totalCols: number; shownRows: number; shownCols: number }

/** The top left corner of a sheet as text, for the table on the page. */
export function toPreview(data: SheetData, maxRows = 100, maxCols = 30): Preview {
  const shownCols = Math.min(data.width, maxCols);
  const shownRows = Math.min(data.rows.length, maxRows);
  const rows: string[][] = [];
  for (let r = 0; r < shownRows; r++) {
    const row: string[] = [];
    for (let c = 0; c < shownCols; c++) {
      const t = cellText(c < data.rows[r].length ? data.rows[r][c] : null);
      row.push(t.length > 200 ? `${t.slice(0, 200)}…` : t);
    }
    rows.push(row);
  }
  return { rows, columns: Array.from({ length: shownCols }, (_, i) => columnName(i)), totalRows: data.rows.length, totalCols: data.width, shownRows, shownCols };
}
