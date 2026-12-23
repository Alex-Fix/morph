/** Makes small .docx files. Only the tests use it. */
import JSZip from 'jszip';

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const WML = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

export const wrapXml = (tag: string, body: string) => `<?xml version="1.0" encoding="UTF-8"?><w:${tag} ${NS}>${body}</w:${tag}>`;
export const text = (t: string, rPr = '') => `<w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${t}</w:t></w:r>`;
export const para = (inner: string, pPr = '') => `<w:p><w:pPr>${pPr}</w:pPr>${inner}</w:p>`;
export const listed = (numId: number, level: number, t: string) => para(text(t), `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${numId}"/></w:numPr>`);
export const level = (i: number, format: string, lvlText: string, extra = '') => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/>${extra}<w:lvlText w:val="${lvlText}"/></w:lvl>`;
export const picture = (rId: string, o: { cx?: number; cy?: number; crop?: string; rot?: number; descr?: string } = {}) =>
  `<w:r><w:drawing><wp:inline><wp:extent cx="${o.cx ?? 1270000}" cy="${o.cy ?? 635000}"/><wp:docPr id="1" name="x" descr="${o.descr ?? 'a > b'}"/><a:graphic><a:graphicData uri="p"><pic:pic><pic:blipFill><a:blip r:embed="${rId}"/>${o.crop ?? ''}</pic:blipFill><pic:spPr><a:xfrm${o.rot ? ` rot="${o.rot}"` : ''}><a:off x="0" y="0"/></a:xfrm></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

export interface Fixture {
  body: string;
  styles?: string;
  numbering?: string;
  footnotes?: string;
  /** Extra files, by path. */
  files?: Record<string, string | Uint8Array>;
  /** Extra relations of the document: id, kind and target. `external` for addresses. */
  rels?: readonly { id: string; kind: string; target: string; external?: true }[];
}

export async function docx(f: Fixture): Promise<Blob> {
  const zip = new JSZip();
  const rels = [...(f.rels ?? [])];
  for (const name of ['styles', 'numbering', 'footnotes'] as const) {
    const xml = f[name];
    if (xml === undefined) continue;
    zip.file(`word/${name}.xml`, wrapXml(name, xml));
    rels.push({ id: `p-${name}`, kind: name, target: `${name}.xml` });
  }
  const relXml = (list: typeof rels) => `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((r) => `<Relationship Id="${r.id}" Type="${REL}/${r.kind}" Target="${r.target}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;
  zip.file('[Content_Types].xml', `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="${WML}.document.main+xml"/></Types>`);
  zip.file('_rels/.rels', relXml([{ id: 'r', kind: 'officeDocument', target: 'word/document.xml' }]));
  zip.file('word/_rels/document.xml.rels', relXml(rels));
  zip.file('word/document.xml', wrapXml('document', `<w:body>${f.body}</w:body>`));
  for (const [path, data] of Object.entries(f.files ?? {})) zip.file(path, data);
  return new Blob([await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })]);
}
