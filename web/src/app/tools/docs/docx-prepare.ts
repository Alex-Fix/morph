/**
 * What happens to a .docx before `mammoth` reads it. `mammoth` drops some things we need (list numbers, hidden text, picture
 * sizes and crops), so they are written into fields it does pass on. Nothing of this is ever saved or shown.
 */
import JSZip from 'jszip';
import { HIDDEN, Note } from './docx-blocks';
import { unpackedTooLarge, unreadableDocx } from './docx-file';
import { DocxLists, DocxStyles } from './docx-styles';

/** One XML part. Text this long is far more than 500 pages, and reading it would need gigabytes of memory. */
export const MAX_XML_CHARS = 60_000_000;

/** Attributes of a tag; `>` may stand inside quotes. */
const ATTRS = `(?:[^>"']|"[^"]*"|'[^']*')*?`;
const VANISH = /<w:vanish(\s[^>]*)?\/>/g;
const DRAWING = /<w:drawing\b[\s\S]*?<\/w:drawing>/g;
const EXTENT = new RegExp(`<wp:extent\\b(${ATTRS})/>`);
const DOCPR = new RegExp(`<wp:docPr\\b${ATTRS}(/?)>`, 'g');
const CROP = new RegExp(`<a:srcRect\\b(${ATTRS})/?>`);
const XFRM = new RegExp(`<pic:spPr\\b${ATTRS}>\\s*<a:xfrm\\b(${ATTRS})>`);
const IMAGEDATA = new RegExp(`<v:imagedata\\b(${ATTRS})(/?)>`, 'g');

const attr = (attrs: string, name: string): string | undefined => new RegExp(`(?:^|\\s)${name}=(?:"([^"]*)"|'([^']*)')`).exec(attrs)?.slice(1).find((v) => v !== undefined);

/** How a picture stands on the page: its size in points and what was cut off each side (0 to 1). */
export interface Placement { w?: number; h?: number; crop?: { l: number; t: number; r: number; b: number }; turn?: 90 | 180 | 270; skip?: true }

const EMU_PER_POINT = 12700;

/** The placement as text for the title of a picture. */
const label = (p: Placement) => `morph:${[p.w ?? 0, p.h ?? 0, p.crop?.l ?? 0, p.crop?.t ?? 0, p.crop?.r ?? 0, p.crop?.b ?? 0, p.turn ?? 0, p.skip ? 1 : 0].join(',')}`;

/** Reads back what `label` wrote. Any other title means that nothing is known. */
export function readPlacement(title: string | null | undefined): Placement {
  if (!/^morph:\d+(\.\d+)?(,\d+(\.\d+)?){7}$/.test(title ?? '')) return {};
  const [w, h, l, t, r, b, turn, skip] = title!.slice(6).split(',').map(Number);
  return { ...(w && h ? { w, h } : {}), ...(l || t || r || b ? { crop: { l, t, r, b } } : {}), ...(turn === 90 || turn === 180 || turn === 270 ? { turn } : {}), ...(skip ? { skip: true } : {}) };
}

function share(attrs: string, side: string): number {
  const v = attr(attrs, side) ?? '0';
  const n = v.endsWith('%') ? parseFloat(v) / 100 : Number(v) / 100_000;
  return Number.isFinite(n) ? Math.round(Math.min(Math.max(n, 0), 1) * 1e5) / 1e5 : 0;
}

function placementOf(drawing: string): Placement {
  if (drawing.split('<pic:pic').length > 2) return {}; // a group of pictures: the size is that of the group
  const out: Placement = {};
  const extent = EXTENT.exec(drawing)?.[1];
  if (extent) {
    const w = Number(attr(extent, 'cx')) / EMU_PER_POINT;
    const h = Number(attr(extent, 'cy')) / EMU_PER_POINT;
    if (w >= 1 && h >= 1 && w < 20_000 && h < 20_000) Object.assign(out, { w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100 });
  }
  const cut = CROP.exec(drawing)?.[1];
  if (cut) {
    const crop = { l: share(cut, 'l'), t: share(cut, 't'), r: share(cut, 'r'), b: share(cut, 'b') };
    if (crop.l + crop.r >= 0.99 || crop.t + crop.b >= 0.99) out.skip = true;
    else if (crop.l || crop.t || crop.r || crop.b) out.crop = crop;
  }
  const rot = Number(attr(XFRM.exec(drawing)?.[1] ?? '', 'rot') ?? 0) / 60_000;
  const turn = (((Math.round(rot / 90) * 90) % 360) + 360) % 360;
  if (turn === 90 || turn === 180 || turn === 270) out.turn = turn;
  return out;
}

/** Marks hidden text and pictures in the XML of a document or its notes. */
export function markDocument(xml: string): string {
  return xml
    .replace(VANISH, (tag, attrs: string | undefined) => (/^(false|0|off)$/.test(attr(attrs ?? '', 'w:val') ?? '') ? tag : `<w:highlight w:val="${HIDDEN}"/>`))
    .replace(DRAWING, (drawing) => {
      const title = label(placementOf(drawing));
      return drawing.replace(DOCPR, (_, end: string) => `<wp:docPr id="0" name="" title="${title}"${end}>`);
    })
    // Pictures from old versions of Word. A cropped one is left out: the cut off part would come back.
    .replace(IMAGEDATA, (tag, attrs: string, end: string) => (/\scrop(top|bottom|left|right)=/.test(attrs) ? `<v:imagedata${attrs.replace(/\so:title=("[^"]*"|'[^']*')/, '')} o:title="${label({ skip: true })}"${end}>` : tag));
}

/** Text that tells what is in the document but will not be in the PDF as it was. */
function readNotes(files: readonly string[], xml: string): Note[] {
  const out: Note[] = [];
  if (files.some((f) => /\/(charts\/chart|diagrams\/data)[^/]*\.xml$/.test(f))) out.push('charts');
  if (/<m:oMath[ >]/.test(xml)) out.push('equations');
  if (/<w:(ins|del|moveFrom|moveTo) /.test(xml)) out.push('changes');
  return out;
}

export interface Prepared { arrayBuffer: ArrayBuffer; styles: DocxStyles; lists: DocxLists; notes: Note[] }

export async function prepareDocx(input: ArrayBuffer): Promise<Prepared> {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(input); } catch { throw unreadableDocx(); }
  const files = Object.keys(zip.files);
  const read = async (path: string | undefined) => {
    const file = path === undefined ? null : zip.file(path);
    if (!file) return null;
    const text = await file.async('string');
    if (text.length > MAX_XML_CHARS) throw unpackedTooLarge();
    return text;
  };

  const main = await findParts(read, '_rels/.rels', '');
  const document = main.get('officeDocument')?.find((p) => zip.file(p)) ?? 'word/document.xml';
  const slash = document.lastIndexOf('/');
  const folder = document.slice(0, slash + 1);
  const parts = await findParts(read, `${folder}_rels/${document.slice(slash + 1)}.rels`, folder);
  const part = (name: string) => parts.get(name)?.find((p) => zip.file(p)) ?? `word/${name}.xml`;

  const xml = await read(document);
  if (xml === null) throw unreadableDocx();
  const styles = new DocxStyles(await read(part('styles')));
  const lists = new DocxLists(await read(part('numbering')), styles);
  const notes = readNotes(files, xml);
  zip.file(document, markDocument(xml));
  for (const name of ['footnotes', 'endnotes']) {
    const text = await read(part(name));
    if (text !== null) zip.file(part(name), markDocument(text));
  }
  if (!lists.empty) zip.file(part('numbering'), lists.labelledXml());
  for (const f of [...(parts.get('header') ?? []), ...(parts.get('footer') ?? [])]) {
    if (/<w:t[ >]|<w:drawing|<w:pict|<w:fld/.test((await read(f)) ?? '')) { notes.push('headers'); break; }
  }
  return { arrayBuffer: await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE', compressionOptions: { level: 1 } }), styles, lists, notes };
}

/** The files a part refers to, by kind ("styles", "numbering"), as paths in the ZIP. */
async function findParts(read: (path: string) => Promise<string | null>, rels: string, folder: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (const [tag] of ((await read(rels)) ?? '').matchAll(new RegExp(`<(?:\\w+:)?Relationship\\s${ATTRS}/?>`, 'g'))) {
    const attrs = tag.replace(/^<\S+/, '');
    const kind = attr(attrs, 'Type')?.split('/').pop();
    const target = attr(attrs, 'Target');
    if (!kind || !target || attr(attrs, 'TargetMode') === 'External') continue;
    const path: string[] = [];
    for (const p of (target.startsWith('/') ? target : folder + target).split('/')) {
      if (p === '..') path.pop();
      else if (p && p !== '.') path.push(p);
    }
    out.set(kind, [...(out.get(kind) ?? []), path.join('/')]);
  }
  return out;
}
