import { buildZip, ZipFile } from '../../core/files/zip';
import { ERR, Limits, DEFAULT_LIMITS, SheetError } from './sheet-model';
import { isPlainNumber } from './sheet-csv';
import { columnName } from './sheet-export';

/** A minimal .xlsx writer: one sheet, text and numbers. Pure apart from the Blob it returns. */

export interface XlsxOptions {
  /** Write plain decimal numbers as numbers (everything else stays text). */
  detectNumbers: boolean;
  /** Make the first row bold. */
  boldHeader: boolean;
  sheetName: string;
}

const MAX_CELL_CHARS = 32_767;

/** Sheet names: at most 31 characters, none of `[]:*?/\`, no leading or trailing apostrophe. */
export function safeSheetName(raw: string): string {
  const s = Array.from(raw.replace(/[[\]:*?/\\\u0000-\u001f]/g, ' ').trim().replace(/^'+|'+$/g, '').trim()).slice(0, 31).join('').trim();
  return !s || s.toLowerCase() === 'history' ? 'Sheet1' : s; // "History" is reserved by Excel
}

/** Text for an XML element or attribute: markup escaped, characters XML cannot hold written as `_xHHHH_` (Excel's own way). */
export function xmlText(s: string): string {
  return s
    .replace(/_x(?=[0-9a-fA-F]{4}_)/g, '_x005F_x')
    .replace(/[\u0000-\u0008\u000b-\u001f￾￿]/g, (c) => `_x${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Attribute text: only & < > " are escaped (a sheet name such as `_x0041_` must stay as it is, unlike in cell text). */
export function xmlAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const STYLES = `${HEAD}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

export function sheetXml(rows: readonly (readonly string[])[], o: XlsxOptions): string {
  const out: string[] = [`${HEAD}<worksheet xmlns="${NS}"><sheetData>`];
  for (let r = 0; r < rows.length; r++) {
    const cells: string[] = [];
    const style = o.boldHeader && r === 0 ? ' s="1"' : '';
    for (let c = 0; c < rows[r].length; c++) {
      const v = rows[r][c];
      if (v === '') {
        if (style) cells.push(`<c r="${columnName(c)}${r + 1}"${style}/>`);
        continue;
      }
      if (v.length > MAX_CELL_CHARS) throw new SheetError(ERR.cellTooLong, 'too_big');
      const ref = `${columnName(c)}${r + 1}`;
      // Text is always written as a string cell, so "=1+1" stays text and is never a formula.
      if (o.detectNumbers && isPlainNumber(v)) cells.push(`<c r="${ref}"${style}><v>${v}</v></c>`);
      else cells.push(`<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xmlText(v)}</t></is></c>`);
    }
    if (cells.length > 0) out.push(`<row r="${r + 1}">${cells.join('')}</row>`);
  }
  out.push('</sheetData></worksheet>');
  return out.join('');
}

/** Builds the .xlsx file. */
export function buildXlsx(rows: readonly (readonly string[])[], o: XlsxOptions, limits: Limits = DEFAULT_LIMITS): Blob {
  if (rows.length === 0) throw new SheetError(ERR.csvEmpty, 'empty');
  if (rows.length > limits.maxRows || rows.some((r) => r.length > limits.maxCols)) throw new SheetError(ERR.csvTooBig, 'too_big');
  const enc = new TextEncoder();
  const part = (name: string, xml: string): ZipFile => ({ name, data: enc.encode(xml) });
  const files: ZipFile[] = [
    part('[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    part('_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    part('xl/workbook.xml', `${HEAD}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets><sheet name="${xmlAttr(safeSheetName(o.sheetName))}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    part('xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`),
    part('xl/styles.xml', STYLES),
    part('xl/worksheets/sheet1.xml', sheetXml(rows, o)),
  ];
  const blob = buildZip(files);
  return new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
