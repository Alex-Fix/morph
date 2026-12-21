import { builtinDateKind, DateKind, formatKind, parseDecimal, serialToIso } from './sheet-dates';
import { Cell, ERR, Limits, SheetData, SheetError, SheetMeta, Truncation } from './sheet-model';
import { Attrs, scanXml, XmlHandler } from './xml-scan';

/** Reading the parts of an .xlsx / .xlsm file (Office Open XML). Pure: no Angular, no DOM. Cached values only, nothing is evaluated. */

/** Excel stores characters that XML cannot hold as `_x000D_`; a literal `_x0041_` is written `_x005F_x0041_`. */
export function unescapeXString(s: string): string {
  return s.indexOf('_x') < 0 ? s : s.replace(/_x([0-9a-fA-F]{4})_/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
}

/** Column letters to a zero-based index (`A` is 0, `AB` is 27). -1 when there are no letters or the column is absurd. */
export function columnIndex(ref: string): number {
  let n = 0;
  let i = 0;
  for (; i < ref.length && i < 4; i++) {
    const c = ref.charCodeAt(i) & 0xdf;
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return i === 0 || i >= 4 ? -1 : n - 1;
}

export interface WorkbookInfo {
  date1904: boolean;
  /** Worksheets in tab order, with the part that holds each one. */
  sheets: (SheetMeta & { path: string })[];
}

/** `xl/workbook.xml` plus `xl/_rels/workbook.xml.rels` (already decoded to text). */
export function parseWorkbook(workbookXml: string, relsXml: string | null, limits: Limits): WorkbookInfo {
  const rels = new Map<string, { target: string; type: string }>();
  if (relsXml) {
    scanXml(relsXml, {
      open(name, a) { if (name === 'Relationship' && a['Id'] !== undefined) rels.set(a['Id'], { target: a['Target'] ?? '', type: a['Type'] ?? '' }); },
      close() { /* nothing */ },
      text() { /* nothing */ },
    }, limits.maxDepth);
  }
  let date1904 = false;
  const sheets: (SheetMeta & { path: string })[] = [];
  scanXml(workbookXml, {
    open(name, a) {
      if (name === 'workbookPr') date1904 = a['date1904'] === '1' || a['date1904'] === 'true';
      else if (name === 'sheet') {
        const rel = a['id'] !== undefined ? rels.get(a['id']) : undefined;
        // Chart sheets and dialog sheets have no cells; only real worksheets are listed.
        if (!rel || !/\/worksheet$/.test(rel.type)) return;
        sheets.push({ index: sheets.length, name: a['name'] ?? `Sheet${sheets.length + 1}`, hidden: a['state'] === 'hidden' || a['state'] === 'veryHidden', path: resolvePart(rel.target) });
      }
    },
    close() { /* nothing */ },
    text() { /* nothing */ },
  }, limits.maxDepth);
  return { date1904, sheets };
}

/** A relationship target relative to `xl/` (or absolute from the package root) to a part name. */
export function resolvePart(target: string): string {
  const parts = (target.startsWith('/') ? target.slice(1) : `xl/${target}`).split('/');
  const out: string[] = [];
  for (const p of parts) {
    if (p === '..') out.pop();
    else if (p !== '.' && p !== '') out.push(p);
  }
  return out.join('/');
}

/** `xl/sharedStrings.xml`: one string per `<si>`; rich text runs are joined, phonetic hints are left out. */
export function parseSharedStrings(xml: string, limits: Limits): string[] {
  const out: string[] = [];
  let cur: string[] | null = null;
  let inT = false;
  let phonetic = 0;
  scanXml(xml, {
    open(name) {
      if (name === 'si') cur = [];
      else if (name === 'rPh') phonetic++;
      else if (name === 't' && cur && !phonetic) inT = true;
    },
    close(name) {
      if (name === 'si') { out.push(unescapeXString((cur ?? []).join(''))); cur = null; }
      else if (name === 'rPh') phonetic--;
      else if (name === 't') inT = false;
    },
    text(s) { if (inT && cur) cur.push(s); },
  }, limits.maxDepth);
  return out;
}

/** `xl/styles.xml`: for every cell format (`cellXfs`), whether it shows a date or time and which kind. */
export function parseStyles(xml: string, limits: Limits): (DateKind | null)[] {
  const custom = new Map<number, DateKind | null>();
  const xfs: (DateKind | null)[] = [];
  let inCellXfs = false;
  scanXml(xml, {
    open(name, a) {
      if (name === 'numFmt') {
        const id = Number(a['numFmtId']);
        if (Number.isInteger(id)) custom.set(id, formatKind(a['formatCode'] ?? ''));
      } else if (name === 'cellXfs') inCellXfs = true;
      else if (name === 'xf' && inCellXfs) {
        const id = Number(a['numFmtId'] ?? 0);
        xfs.push(custom.has(id) ? custom.get(id)! : builtinDateKind(id));
      }
    },
    close(name) { if (name === 'cellXfs') inCellXfs = false; },
    text() { /* nothing */ },
  }, limits.maxDepth);
  return xfs;
}

/** Builds the rows of a sheet while the XML is scanned. Positions beyond the limits are dropped and reported. */
export class SheetBuilder {
  readonly rows: Cell[][] = [];
  truncated: Truncation | null = null;
  private allocated = 0;
  private width = 0;

  constructor(private readonly limits: Limits) {}

  /** Puts a non-empty value at a zero-based position. */
  set(row: number, col: number, value: Cell): void {
    const { limits } = this;
    if (row >= limits.maxRows) { this.truncated ??= 'rows'; return; }
    if (col >= limits.maxCols) { this.truncated ??= 'cols'; return; }
    let r = this.rows[row] as Cell[] | undefined;
    if (!r) {
      // Rows skipped on the way stay holes (empty); they take no memory.
      r = this.rows[row] = [];
    }
    if (col >= r.length) {
      const grow = col + 1 - r.length;
      if (this.allocated + grow > limits.maxCells) { this.truncated ??= 'cells'; return; }
      this.allocated += grow;
      for (let k = r.length; k < col; k++) r[k] = null;
      r.length = col + 1;
    }
    r[col] = value;
    if (col + 1 > this.width) this.width = col + 1;
  }

  /** Puts a whole row (non-empty, holes already filled with null) at `row` and `repeat - 1` rows after it, sharing one array. */
  setRow(row: number, cells: Cell[], repeat: number): void {
    const { limits } = this;
    for (let k = 0; k < repeat; k++) {
      if (row + k >= limits.maxRows) { this.truncated ??= 'rows'; return; }
      if (this.allocated + cells.length > limits.maxCells) { this.truncated ??= 'cells'; return; }
      this.allocated += cells.length;
      this.rows[row + k] = cells;
    }
    if (cells.length > this.width) this.width = cells.length;
  }

  /** Marks that something past a limit was dropped. */
  cut(why: Truncation): void { this.truncated ??= why; }

  /** The finished sheet: holes become empty rows, empty rows at the end are dropped. */
  finish(): SheetData {
    const rows = this.rows;
    let n = rows.length;
    while (n > 0 && (!rows[n - 1] || rows[n - 1].every((c) => c === null))) n--;
    const out: Cell[][] = new Array<Cell[]>(n);
    const empty: Cell[] = [];
    for (let i = 0; i < n; i++) out[i] = rows[i] ?? empty;
    let width = 0;
    for (const r of out) {
      let w = r.length;
      while (w > 0 && r[w - 1] === null) w--;
      if (w > width) width = w;
    }
    return { rows: out, width, truncated: this.truncated };
  }
}

/** `xl/worksheets/sheetN.xml`. Formulas are never evaluated: the cached value (`<v>`) is the cell. */
export function parseSheet(xml: string, strings: readonly string[], styles: readonly (DateKind | null)[], date1904: boolean, limits: Limits): SheetData {
  const b = new SheetBuilder(limits);
  let row = -1;
  let col = -1;
  let type = '';
  let style = -1;
  let inC = false;
  let inV = false;
  let inIs = false;
  let inT = false;
  let phonetic = 0;
  let v = '';
  let is = '';
  const h: XmlHandler = {
    open(name, a: Attrs) {
      switch (name) {
        case 'row': {
          const r = a['r'] !== undefined ? Number(a['r']) - 1 : row + 1;
          row = Number.isInteger(r) && r >= 0 ? r : row + 1;
          col = -1;
          break;
        }
        case 'c': {
          const ci = a['r'] !== undefined ? columnIndex(a['r']) : -1;
          col = ci >= 0 ? ci : col + 1;
          type = a['t'] ?? 'n';
          style = a['s'] !== undefined ? Number(a['s']) : -1;
          inC = true;
          v = '';
          is = '';
          break;
        }
        case 'v': if (inC) inV = true; break;
        case 'is': if (inC) inIs = true; break;
        case 'rPh': phonetic++; break;
        case 't': if (inIs && !phonetic) inT = true; break;
      }
    },
    close(name) {
      switch (name) {
        case 'c': {
          inC = false;
          const value = cellValue(type, v, is, style, strings, styles, date1904);
          if (value !== null) b.set(row, col, value);
          break;
        }
        case 'v': inV = false; break;
        case 'is': inIs = false; break;
        case 'rPh': phonetic--; break;
        case 't': inT = false; break;
      }
    },
    text(s) {
      if (inV) v += s;
      else if (inT) is += s;
    },
  };
  scanXml(xml, h, limits.maxDepth);
  return b.finish();
}

function cellValue(type: string, v: string, is: string, style: number, strings: readonly string[], styles: readonly (DateKind | null)[], date1904: boolean): Cell {
  switch (type) {
    case 's': {
      const i = Number(v);
      const s = Number.isInteger(i) ? strings[i] : undefined;
      return s === undefined || s === '' ? null : s;
    }
    case 'inlineStr': {
      const s = unescapeXString(is);
      return s === '' ? null : s;
    }
    case 'str': case 'e': case 'd': return v === '' ? null : unescapeXString(v);
    case 'b': return v === '' ? null : v.trim() === '1' || v.trim().toLowerCase() === 'true';
    default: {
      if (v.trim() === '') return null;
      const n = parseDecimal(v);
      if (n === null) return v;
      const kind = style >= 0 ? styles[style] ?? null : null;
      if (kind) {
        const iso = serialToIso(n, kind, date1904);
        if (iso !== null) return iso;
      }
      return n;
    }
  }
}

export function noWorkbook(): SheetError {
  return new SheetError(ERR.notSheet, 'unsupported');
}
