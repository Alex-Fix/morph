import { buildZip, crc32 } from '../../core/files/zip';
import { deflateRaw } from './sheet-zip';

/** Helpers for the specs: build small xlsx and ods files in memory. Not part of the app. */
const enc = new TextEncoder();
export const bytes = async (b: Blob) => new Uint8Array(await b.arrayBuffer());

export async function zipOf(files: Record<string, string | Uint8Array>, deflate = false): Promise<Uint8Array> {
  const list = [];
  for (const [name, content] of Object.entries(files)) {
    const data = typeof content === 'string' ? enc.encode(content) : content;
    list.push(deflate ? { name, data: await deflateRaw(data), deflated: { size: data.length, crc: crc32(data) } } : { name, data });
  }
  return bytes(buildZip(list));
}

const X = '<?xml version="1.0" encoding="UTF-8"?>';
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const RT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export interface XlsxSpec {
  sheets: { name: string; xml: string; state?: string }[];
  shared?: string;
  styles?: string;
  date1904?: boolean;
  extra?: Record<string, string>;
}

export function xlsxFiles(s: XlsxSpec): Record<string, string> {
  const files: Record<string, string> = {
    '[Content_Types].xml': `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    'xl/workbook.xml': `${X}<workbook ${NS}>${s.date1904 ? '<workbookPr date1904="1"/>' : ''}<sheets>${s.sheets.map((sh, i) => `<sheet name="${sh.name}" sheetId="${i + 1}"${sh.state ? ` state="${sh.state}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${s.sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RT}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`,
    ...s.extra,
  };
  s.sheets.forEach((sh, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = `${X}<worksheet ${NS}><sheetData>${sh.xml}</sheetData></worksheet>`; });
  if (s.shared) files['xl/sharedStrings.xml'] = `${X}<sst ${NS}>${s.shared}</sst>`;
  if (s.styles) files['xl/styles.xml'] = `${X}<styleSheet ${NS}>${s.styles}</styleSheet>`;
  return files;
}

export interface OdsSpec { body: string; styles?: string }

export function odsFiles(s: OdsSpec): Record<string, string> {
  return {
    mimetype: 'application/vnd.oasis.opendocument.spreadsheet',
    'content.xml': `${X}<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"><office:automatic-styles>${s.styles ?? ''}</office:automatic-styles><office:body><office:spreadsheet>${s.body}</office:spreadsheet></office:body></office:document-content>`,
  };
}
