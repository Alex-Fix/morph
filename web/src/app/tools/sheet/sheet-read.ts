import { DateKind } from './sheet-dates';
import { parseOds } from './ods';
import { parseSharedStrings, parseSheet, parseStyles, parseWorkbook, WorkbookInfo } from './ooxml';
import { DEFAULT_LIMITS, ERR, Limits, SheetData, SheetError, SheetMeta } from './sheet-model';
import { SheetZip } from './sheet-zip';
import { decodeXml } from './xml-scan';

export type WorkbookKind = 'xlsx' | 'ods';

/** An opened spreadsheet file. Parsing of a sheet happens on demand. Nothing in the file is ever run or evaluated. */
export interface Workbook {
  kind: WorkbookKind;
  sheets: SheetMeta[];
  readSheet(index: number): Promise<SheetData>;
}

const ODS_MIME = 'application/vnd.oasis.opendocument.spreadsheet';

/** Opens .xlsx / .xlsm / .ods bytes. Old .xls (OLE2), .xlsb and encrypted files are named in the error, never parsed. */
export async function openWorkbook(b: Uint8Array, limits: Limits = DEFAULT_LIMITS): Promise<Workbook> {
  if (b.length > limits.maxInput) throw new SheetError(ERR.tooBig, 'too_big');
  // OLE2 container: .xls, and Excel's encrypted .xlsx too.
  if (b.length >= 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) throw new SheetError(ERR.oldXls, 'unsupported');
  if (b.length < 22 || b[0] !== 0x50 || b[1] !== 0x4b) throw new SheetError(ERR.notSheet, 'unsupported');
  const zip = new SheetZip(b, limits);
  if (zip.has('xl/workbook.xml')) return openXlsx(zip, limits);
  if (zip.has('xl/workbook.bin')) throw new SheetError(ERR.oldXls, 'unsupported');
  if (zip.has('content.xml')) return openOds(zip, limits);
  throw new SheetError(ERR.notSheet, 'unsupported');
}

async function text(zip: SheetZip, name: string): Promise<string | null> {
  const b = await zip.read(name);
  return b ? decodeXml(b) : null;
}

async function openXlsx(zip: SheetZip, limits: Limits): Promise<Workbook> {
  const wb = (await text(zip, 'xl/workbook.xml'))!;
  const rels = await text(zip, 'xl/_rels/workbook.xml.rels');
  const info: WorkbookInfo = parseWorkbook(wb, rels, limits);
  if (info.sheets.length === 0) throw new SheetError(ERR.noSheet, 'unsupported');
  let strings: string[] | null = null;
  let styles: (DateKind | null)[] | null = null;
  return {
    kind: 'xlsx',
    sheets: info.sheets.map(({ index, name, hidden }) => ({ index, name, hidden })),
    async readSheet(index) {
      const s = info.sheets[index];
      if (!s) throw new SheetError(ERR.noSheet, 'unsupported');
      zip.resetBudget();
      const xml = await text(zip, s.path);
      if (xml === null) throw new SheetError(ERR.corrupt);
      strings ??= parseSharedStrings((await text(zip, 'xl/sharedStrings.xml')) ?? '<sst/>', limits);
      styles ??= parseStyles((await text(zip, 'xl/styles.xml')) ?? '<styleSheet/>', limits);
      return parseSheet(xml, strings, styles, info.date1904, limits);
    },
  };
}

async function openOds(zip: SheetZip, limits: Limits): Promise<Workbook> {
  const mime = await zip.read('mimetype', 256);
  if (mime && new TextDecoder().decode(mime).trim().replace(/-template$/, '') !== ODS_MIME) throw new SheetError(ERR.notSheet, 'unsupported');
  const manifest = await zip.read('META-INF/manifest.xml');
  if (manifest && /encryption-data/.test(new TextDecoder().decode(manifest))) throw new SheetError(ERR.encrypted, 'unsupported');
  const content = decodeXml((await zip.read('content.xml'))!);
  const { sheets } = parseOds(content, -1, limits);
  if (sheets.length === 0) throw new SheetError(ERR.noSheet, 'unsupported');
  return {
    kind: 'ods',
    sheets,
    async readSheet(index) {
      if (!sheets[index]) throw new SheetError(ERR.noSheet, 'unsupported');
      return parseOds(content, index, limits).data ?? { rows: [], width: 0, truncated: null };
    },
  };
}
