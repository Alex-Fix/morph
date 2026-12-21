import { DEFAULT_LIMITS, ERR, Limits, SheetError } from './sheet-model';

/** Reading CSV text for the CSV to .xlsx direction. Pure: no Angular, no DOM. */

export type Delimiter = ',' | ';' | '\t' | '|';
const CANDIDATES: readonly Delimiter[] = [',', ';', '\t', '|'];

/** Picks the delimiter that appears most in the first line outside quotes (comma when none does). */
export function detectDelimiter(text: string): Delimiter {
  const counts = new Map<string, number>();
  let inQ = false;
  for (let i = 0, n = Math.min(text.length, 65_536); i < n; i++) {
    const c = text[i];
    if (c === '"') inQ = !inQ;
    else if (!inQ && (c === '\n' || c === '\r')) break;
    else if (!inQ) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  let best: Delimiter = ',';
  let max = 0;
  for (const d of CANDIDATES) {
    const k = counts.get(d) ?? 0;
    if (k > max) { max = k; best = d; }
  }
  return best;
}

/**
 * Splits CSV text into rows of strings (RFC 4180: quoted cells, doubled quotes, line breaks inside quotes; LF, CRLF or CR end a
 * row). A leading byte order mark is dropped, and empty rows at the end are dropped. Over the limits it throws instead of growing.
 */
export function parseCsv(text: string, delimiter: Delimiter, limits: Limits = DEFAULT_LIMITS): string[][] {
  if (text.length > limits.maxCsvChars) throw new SheetError(ERR.csvTooBig, 'too_big');
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = text.length;
  const d = delimiter.charCodeAt(0);
  const rows: string[][] = [];
  let row: string[] = [];
  let cells = 0;
  const endRow = () => {
    if (rows.length >= limits.maxRows) throw new SheetError(ERR.csvTooBig, 'too_big');
    cells += row.length;
    if (cells > limits.maxCells) throw new SheetError(ERR.csvTooBig, 'too_big');
    rows.push(row);
    row = [];
  };
  const pushCell = (s: string) => {
    if (row.length >= limits.maxCols) throw new SheetError(ERR.csvTooBig, 'too_big');
    row.push(s);
  };
  while (i < n) {
    let cell = '';
    if (text.charCodeAt(i) === 0x22) {
      // Quoted cell
      i++;
      for (;;) {
        const q = text.indexOf('"', i);
        if (q < 0) { cell += text.slice(i); i = n; break; } // unterminated: take the rest
        cell += text.slice(i, q);
        if (text.charCodeAt(q + 1) === 0x22) { cell += '"'; i = q + 2; } else { i = q + 1; break; }
      }
      // Stray text between the closing quote and the delimiter is kept as it is.
      let j = i;
      while (j < n && text.charCodeAt(j) !== d && text[j] !== '\n' && text[j] !== '\r') j++;
      cell += text.slice(i, j);
      i = j;
    } else {
      let j = i;
      while (j < n && text.charCodeAt(j) !== d && text[j] !== '\n' && text[j] !== '\r') j++;
      cell = text.slice(i, j);
      i = j;
    }
    pushCell(cell);
    if (i >= n) break;
    const c = text[i];
    if (c === delimiter) {
      i++;
      if (i >= n) { pushCell(''); break; }
    } else {
      i += c === '\r' && text[i + 1] === '\n' ? 2 : 1;
      endRow();
      if (i >= n) break;
    }
  }
  if (row.length > 0) endRow();
  while (rows.length > 0 && rows[rows.length - 1].every((c) => c === '')) rows.pop();
  return rows;
}

/** Plain decimal numbers only (no leading zeros, no plus sign, no exponent, at most 15 digits), so no ID, phone number or code is changed. */
export function isPlainNumber(s: string): boolean {
  return /^-?(0|[1-9]\d*)(\.\d+)?$/.test(s) && s.replace(/[-.]/g, '').length <= 15 && s !== '-0';
}
