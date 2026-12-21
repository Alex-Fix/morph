import { ERR, LIMITS, SqliteError } from './sqlite-model';

/** Pick the separator that appears most (outside quotes) in the first lines. */
export function detectDelimiter(text: string): string {
  const sample = text.slice(0, 20_000);
  let best = ',';
  let bestCount = 0;
  for (const d of [',', ';', '\t', '|']) {
    let count = 0;
    let quoted = false;
    let lines = 0;
    for (let i = 0; i < sample.length && lines < 5; i++) {
      const c = sample[i];
      if (c === '"') quoted = !quoted;
      else if (!quoted && c === d) count++;
      else if (!quoted && c === '\n') lines++;
    }
    if (count > bestCount) {
      best = d;
      bestCount = count;
    }
  }
  return best;
}

/** RFC 4180 parser: quoted fields, doubled quotes, CRLF or LF, a byte order mark. Stops with an error past the row limit. */
export function parseCsvRows(text: string, delimiter: string, maxRows: number = LIMITS.maxCsvRows + 1): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = text.length;
  const endField = () => { row.push(field); field = ''; };
  const endRow = () => {
    endField();
    if (!(row.length === 1 && row[0] === '')) rows.push(row); // skip blank lines
    row = [];
    if (rows.length > maxRows) throw new SqliteError(ERR.csvRows, 'csv_rows');
  };
  for (; i < n; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delimiter) endField();
    else if (c === '\n') endRow();
    else if (c === '\r') { if (text[i + 1] === '\n') i++; endRow(); }
    else field += c;
  }
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/** Column names: trimmed, empty ones become column_N, repeated ones get _2, _3 (compared without case, as SQLite does). */
export function columnNames(raw: readonly string[]): string[] {
  const used = new Set<string>();
  return raw.map((r, i) => {
    let base = r.trim().replace(/\u0000/g, '') || `column_${i + 1}`;
    let name = base;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base}_${k}`;
    used.add(name.toLowerCase());
    return name;
  });
}

/** A table name from a file name: the stem, with anything but letters, digits, _ and - turned into _. */
export function tableNameFromFile(file: string): string {
  const stem = file.replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '');
  return stem || 'imported';
}

export type ColType = 'INTEGER' | 'REAL' | 'TEXT';

/** INTEGER when every non-blank value is a plain integer that fits, REAL when all are numbers, otherwise TEXT. Leading zeros keep a column TEXT. */
export function inferTypes(rows: readonly (readonly string[])[], count: number): ColType[] {
  const types: ColType[] = Array(count).fill('INTEGER');
  const seen: boolean[] = Array(count).fill(false);
  for (const r of rows) {
    for (let c = 0; c < count; c++) {
      const v = (r[c] ?? '').trim();
      if (v === '' || types[c] === 'TEXT') continue;
      seen[c] = true;
      const isInt = /^-?(0|[1-9]\d{0,14})$/.test(v) && String(Number(v)) === v;
      // A plain run of digits that a double cannot hold exactly (16+ digits, "-0") stays text instead of being rounded.
      const plainDigits = /^-?\d+$/.test(v);
      const isReal = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(v) && Number.isFinite(Number(v)) && (!plainDigits || (v.replace('-', '').length <= 15 && String(Number(v)) === v));
      if (types[c] === 'INTEGER' && !isInt) types[c] = isReal ? 'REAL' : 'TEXT';
      else if (types[c] === 'REAL' && !isReal) types[c] = 'TEXT';
    }
  }
  return types.map((t, c) => (seen[c] ? t : 'TEXT'));
}

export interface CsvImport { names: string[]; types: ColType[]; rows: string[][] }

/** Parse a CSV and shape it for a table: names, types and rows padded or cut to the column count. */
export function prepareCsv(text: string, header: boolean, delimiter?: string): CsvImport {
  const all = parseCsvRows(text, delimiter ?? detectDelimiter(text));
  if (all.length === 0) throw new SqliteError(ERR.csvEmpty, 'csv_empty');
  const width = header ? all[0].length : Math.max(...all.map((r) => r.length));
  if (width > LIMITS.maxColumns) throw new SqliteError(ERR.csvColumns, 'csv_columns');
  const names = header ? columnNames(all[0]) : columnNames(Array(width).fill(''));
  const body = (header ? all.slice(1) : all).map((r) => (r.length === width ? r : Array.from({ length: width }, (_, i) => r[i] ?? '')));
  if (body.length > LIMITS.maxCsvRows) throw new SqliteError(ERR.csvRows, 'csv_rows');
  return { names, types: inferTypes(body, width), rows: body };
}
