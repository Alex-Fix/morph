import { SheetBuilder } from './ooxml';
import { odfTime, parseDecimal } from './sheet-dates';
import { Cell, Limits, SheetData, SheetMeta } from './sheet-model';
import { scanXml, XML_STOP } from './xml-scan';

/** Reading `content.xml` of an .ods file (OpenDocument). Pure: no Angular, no DOM. */

const clampInt = (s: string | undefined): number => {
  const n = s === undefined ? 1 : Number(s);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
};

function cellValue(attrs: Readonly<Record<string, string>>, text: string): Cell {
  // Ask for the `office:` attribute first: LibreOffice also writes `calcext:value-type`, which can differ.
  const a = (k: string): string | undefined => attrs[`office:${k}`] ?? attrs[k];
  const t = a('value-type');
  switch (t) {
    case 'float': case 'percentage': case 'currency': {
      const raw = a('value');
      if (raw === undefined || raw.trim() === '') return null;
      const n = parseDecimal(raw);
      return n === null ? raw : n;
    }
    case 'date': return a('date-value') ?? (text || null);
    case 'time': { const tv = a('time-value'); return tv !== undefined ? odfTime(tv) : text || null; }
    case 'boolean': return a('boolean-value') === undefined ? null : a('boolean-value') === 'true';
    case 'string': {
      const s = a('string-value') ?? text;
      return s === '' ? null : s;
    }
    default: return text === '' ? null : text;
  }
}

/**
 * Scans the document. With `target` below 0 only the sheet list is collected; otherwise that sheet is read and the scan stops
 * as soon as it ends. Repeated rows and columns are never expanded beyond the limits: empty ones only move the position, and a
 * repeated row with content shares one array (and counts against the cell limit once per repeat).
 */
export function parseOds(xml: string, target: number, limits: Limits): { sheets: SheetMeta[]; data: SheetData | null } {
  const sheets: SheetMeta[] = [];
  const hiddenStyles = new Set<string>();
  let styleName = '';
  let styleIsTable = false;
  let tableDepth = 0;
  let current = -1;
  let builder: SheetBuilder | null = null;
  let data: SheetData | null = null;

  let rowIdx = 0;
  let rowRepeat = 1;
  let rowCells: Cell[] = [];
  let col = 0;
  // Inside a cell
  let inCell = false;
  let cellAttrs: Readonly<Record<string, string>> = {};
  let colRepeat = 1;
  let text = '';
  let paragraphs = 0;
  let inP = 0;
  let annotation = 0;
  /** Depth inside a frame, text box or nested table within the cell: its text is not the cell's text. */
  let nested = 0;

  scanXml(xml, {
    open(name, a) {
      switch (name) {
        case 'style': styleName = a['name'] ?? ''; styleIsTable = a['family'] === 'table'; break;
        case 'table-properties': if (styleIsTable && a['display'] === 'false') hiddenStyles.add(styleName); break;
        case 'table':
          if (++tableDepth > 1) { if (inCell) nested++; }
          else {
            current = sheets.length;
            sheets.push({ index: current, name: a['name'] ?? `Sheet${current + 1}`, hidden: hiddenStyles.has(a['style-name'] ?? '\u0000') || a['display'] === 'false' });
            rowIdx = 0;
            if (current === target) builder = new SheetBuilder(limits);
          }
          break;
        case 'table-row':
          if (tableDepth === 1 && builder) { rowRepeat = clampInt(a['number-rows-repeated']); rowCells = []; col = 0; }
          break;
        case 'table-cell': case 'covered-table-cell':
          if (tableDepth === 1 && builder) {
            inCell = true;
            cellAttrs = a;
            colRepeat = clampInt(a['number-columns-repeated']);
            text = '';
            paragraphs = 0;
            inP = 0;
            annotation = 0;
            nested = 0;
          }
          break;
        case 'frame': case 'text-box': if (inCell) nested++; break;
        case 'p': case 'h':
          if (inCell && annotation === 0 && nested === 0) { if (paragraphs++ > 0) text += '\n'; inP++; }
          break;
        case 'annotation': if (inCell && nested === 0) annotation++; break;
        case 's': if (inP && !annotation && !nested) text += ' '.repeat(Math.min(clampInt(a['c']), 1000)); break;
        case 'tab': if (inP && !annotation && !nested) text += '\t'; break;
        case 'line-break': if (inP && !annotation && !nested) text += '\n'; break;
      }
    },
    close(name) {
      switch (name) {
        case 'style': styleName = ''; styleIsTable = false; break;
        case 'frame': case 'text-box': if (inCell && nested > 0) nested--; break;
        case 'p': case 'h': if (inCell && annotation === 0 && nested === 0 && inP > 0) inP--; break;
        case 'annotation': if (inCell && annotation > 0) annotation--; break;
        case 'table-cell': case 'covered-table-cell':
          if (inCell && tableDepth === 1) {
            inCell = false;
            const covered = name === 'covered-table-cell';
            const v = covered ? null : cellValue(cellAttrs, text);
            if (v !== null && builder) {
              for (let k = 0; k < colRepeat; k++) {
                if (col + k >= limits.maxCols) { builder.cut('cols'); break; }
                rowCells[col + k] = v;
              }
            }
            col += colRepeat;
          }
          break;
        case 'table-row':
          if (tableDepth === 1 && builder) {
            if (rowCells.length > 0) {
              for (let k = 0; k < rowCells.length; k++) if (rowCells[k] === undefined) rowCells[k] = null;
              builder.setRow(rowIdx, rowCells, rowRepeat);
            }
            rowIdx += rowRepeat;
          }
          break;
        case 'table':
          if (tableDepth > 1 && inCell && nested > 0) nested--;
          if (--tableDepth === 0 && builder && current === target) {
            data = builder.finish();
            builder = null;
            throw XML_STOP;
          }
          break;
      }
    },
    text(s) {
      if (inCell && inP > 0 && annotation === 0 && nested === 0) text += s;
    },
  }, limits.maxDepth);
  return { sheets, data };
}
