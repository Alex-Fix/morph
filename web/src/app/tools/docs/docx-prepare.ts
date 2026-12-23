/**
 * What happens to a .docx before `mammoth` reads it. `mammoth` shows hidden text and drops some things we need (list numbers,
 * picture sizes and crops). So it never gets the file itself, but a new one written here, with only what is known and visible:
 * something this code does not know cannot show by mistake. Nothing of this is ever saved or shown.
 */
import JSZip from 'jszip';
import { Note } from './docx-blocks';
import { unpackedTooLarge, unreadableDocx } from './docx-file';
import { DocxLists, DocxStyles, Mark, StyleLook } from './docx-styles';
import { XmlElement, attrOf, child, elements, escapeXml, everything, nameOf, parseXml, toggle } from './docx-xml';

/** All XML parts together. Text this long is far more than 500 pages, and reading it would need gigabytes of memory. */
export const MAX_XML_CHARS = 60_000_000;
const MAX_GRID = 63;

/** How a picture stands on the page: its size in points and what was cut off each side (0 to 1). */
export interface Placement { w?: number; h?: number; crop?: { l: number; t: number; r: number; b: number }; turn?: 90 | 180 | 270 }
/** A picture of the document. Without `read` it cannot be shown as the author wanted, so it is left out and counted. */
export interface Picture { place: Placement; read?: () => Promise<Uint8Array> }

const EMU_PER_POINT = 12700;

/** The number of a picture in the list of pictures, from the text `mammoth` passes on. */
export function pictureIndex(title: string | null | undefined): number | undefined {
  const m = /^morph:(\d{1,9})$/.exec(title ?? '');
  return m ? Number(m[1]) : undefined;
}

function share(e: XmlElement, side: string): number {
  const v = attrOf(e, side) ?? '0';
  const n = v.trim().endsWith('%') ? parseFloat(v) / 100 : Number(v) / 100_000;
  return Number.isFinite(n) ? Math.round(n * 1e5) / 1e5 : NaN;
}

/** Size, crop and turn of a picture. Null when a part of it is hidden in a way that is not understood here. */
export function placementOf(pic: XmlElement, extent: XmlElement | undefined): Placement | null {
  const out: Placement = {};
  const w = Number(attrOf(extent, 'cx')) / EMU_PER_POINT;
  const h = Number(attrOf(extent, 'cy')) / EMU_PER_POINT;
  if (w >= 1 && h >= 1 && w < 20_000 && h < 20_000) Object.assign(out, { w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100 });

  const fill = child(pic, 'pic:blipFill');
  const look = child(pic, 'pic:spPr');
  if (child(fill, 'a:tile')) return null;
  const stretch = child(child(fill, 'a:stretch'), 'a:fillRect');
  if (stretch && ['l', 't', 'r', 'b'].some((s) => share(stretch, s) !== 0)) return null;
  const geometry = child(look, 'a:prstGeom');
  if (child(look, 'a:custGeom') || (geometry && attrOf(geometry, 'prst') !== 'rect')) return null; // a circle or a star hides the corners

  const cut = child(fill, 'a:srcRect');
  if (cut) {
    const crop = { l: share(cut, 'l'), t: share(cut, 't'), r: share(cut, 'r'), b: share(cut, 'b') };
    for (const side of ['l', 't', 'r', 'b'] as const) {
      if (Number.isNaN(crop[side])) return null;
      crop[side] = Math.max(crop[side], 0); // below 0 the picture gets a margin
    }
    if (crop.l + crop.r >= 0.99 || crop.t + crop.b >= 0.99) return null;
    if (crop.l || crop.t || crop.r || crop.b) out.crop = crop;
  }
  const rot = Number(attrOf(child(look, 'a:xfrm'), 'rot') ?? 0) / 60_000;
  const turn = (((Math.round(rot / 90) * 90) % 360) + 360) % 360;
  if (turn === 90 || turn === 180 || turn === 270) out.turn = turn;
  return out;
}

/** The styles of old drawings (VML) are written like CSS. */
const vmlHidden = (e: XmlElement) => (attrOf(e, 'style') ?? '').split(';').some((d) => /^\s*(visibility\s*:\s*hidden|display\s*:\s*none|mso-hide\s*:\s*(?!f|0|none))/i.test(d));

/** Whether a picture in an old drawing shows whole: no crop, and in a plain frame. */
function vmlWhole(image: XmlElement): boolean {
  for (const side of ['croptop', 'cropbottom', 'cropleft', 'cropright']) if (!/^\s*-?0*(\.0*)?(f|%)?\s*$/.test(attrOf(image, side) ?? '0')) return false;
  const frame = image.parentNode as XmlElement;
  return nameOf(frame) === 'v:rect' || (nameOf(frame) === 'v:shape' && /_t75$/.test(attrOf(frame, 'type') ?? '') && attrOf(frame, 'path') === undefined);
}

const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
/** Elements that only wrap others. `mammoth` would drop what is in some of them. */
const WRAPPERS = new Set([
  'w:customXml', 'w:ins', 'w:moveTo', 'w:smartTag', 'w:fldSimple', 'w:dir', 'w:bdo', 'w:sdtContent', 'w:txbxContent', 'w:object', 'w:ruby', 'w:rubyBase',
  'v:shape', 'v:roundrect', 'v:rect', 'v:oval', 'v:group', 'v:textbox',
]);
const INNER = new Set(['v:shape', 'v:roundrect', 'v:rect', 'v:oval', 'v:group', 'w:txbxContent', 'w:tbl']);

/** Where an element stands: the styles that count for it, and whether page breaks count there. */
interface Place { paragraph: StyleLook; table: StyleLook | null; inner: boolean }

interface Relations { links: Map<string, string>; images: Map<string, string | null> }

/** Writes the visible part of one XML part (the text, or the notes). */
class Writer {
  private readonly out: string[] = [];
  /** Counts what can be seen, to tell whether a paragraph has anything left. */
  private seen = 0;
  /** Parts of fields from paragraphs that are gone: a field can start in one paragraph and end in another. */
  private carried = '';

  constructor(private readonly styles: DocxStyles, private readonly rels: Relations, private readonly open: (path: string) => (() => Promise<Uint8Array>) | undefined, private readonly pictures: Picture[], private readonly notes: Set<Note>, private readonly breakAfter: ReadonlySet<XmlElement>) {}

  write(parent: XmlElement): string {
    this.children(parent, { paragraph: this.styles.defaults, table: null, inner: false });
    return this.out.join('');
  }

  private children(parent: XmlElement, at: Place): void {
    for (const e of elements(parent)) this.element(e, at);
  }

  private show(xml: string): void {
    this.out.push(xml);
    this.seen++;
  }

  private element(e: XmlElement, at: Place): void {
    const name = nameOf(e);
    if (WRAPPERS.has(name)) {
      if (name.startsWith('v:') && vmlHidden(e)) { this.hide(e); return; }
      this.children(e, INNER.has(name) ? { ...at, inner: true } : at);
      return;
    }
    switch (name) {
      case 'w:p': this.paragraph(e, at); break;
      case 'w:r': this.run(e, at); break;
      case 'w:tbl': this.table(e, at); break;
      case 'mc:AlternateContent': this.alternate(e, at); break;
      case 'w:hyperlink': {
        const id = attrOf(e, 'r:id');
        const anchor = attrOf(e, 'w:anchor');
        const known = id !== undefined && this.rels.links.has(id);
        if (known) this.out.push(`<w:hyperlink r:id="${escapeXml(id)}"${anchor ? ` w:anchor="${escapeXml(anchor)}"` : ''}>`);
        this.children(e, at);
        if (known) this.out.push('</w:hyperlink>');
        break;
      }
      case 'w:sdt': {
        const box = child(child(e, 'w:sdtPr'), 'w14:checkbox');
        const content = child(e, 'w:sdtContent');
        if (!content) break;
        const from = this.seen;
        if (!box) { this.children(content, at); break; }
        const checked = child(box, 'w14:checked');
        const on = checked !== undefined && !/^(false|0)$/.test(attrOf(checked, 'w14:val') ?? '');
        const start = this.out.length;
        this.out.push(`<w:sdt><w:sdtPr><w14:checkbox><w14:checked w14:val="${on ? 1 : 0}"/></w14:checkbox></w:sdtPr><w:sdtContent>`);
        this.children(content, at);
        this.out.push('</w:sdtContent></w:sdt>');
        if (this.seen === from) this.out.length = start; // hidden: without its text the box would come back
        break;
      }
      case 'w:footnoteReference': this.show(`<w:footnoteReference w:id="${escapeXml(attrOf(e, 'w:id') ?? '')}"/>`); break;
      case 'w:endnoteReference': this.show(`<w:endnoteReference w:id="${escapeXml(attrOf(e, 'w:id') ?? '')}"/>`); break;
      case 'w:commentReference': this.out.push('<w:commentReference w:id="0"/>'); break;
      case 'w:t': this.show(`<w:t>${escapeXml(e.textContent ?? '')}</w:t>`); break;
      case 'w:tab': case 'w:noBreakHyphen': case 'w:softHyphen': this.show(`<${name}/>`); break;
      case 'w:cr': this.show('<w:br/>'); break;
      case 'w:br': { const type = attrOf(e, 'w:type'); this.show(type ? `<w:br w:type="${escapeXml(type)}"/>` : '<w:br/>'); break; }
      case 'w:sym': this.show(`<w:sym w:font="${escapeXml(attrOf(e, 'w:font') ?? '')}" w:char="${escapeXml(attrOf(e, 'w:char') ?? '')}"/>`); break;
      case 'w:fldChar': case 'w:instrText': this.field(e); break;
      case 'w:drawing': this.drawing(e); break;
      case 'w:pict': this.out.push('<w:pict>'); this.children(e, at); this.out.push('</w:pict>'); break;
      case 'v:imagedata': this.picture(vmlWhole(e) ? {} : null, attrOf(e, 'r:id')); break;
      default: // not known here, so it is not in the PDF
    }
  }

  /** Word offers new content with an older form to fall back on. `mammoth` reads the older one, so that is what is written. */
  private alternate(e: XmlElement, at: Place): void {
    const all = [...elements(e)];
    for (const c of all) for (const x of everything(c)) if (nameOf(x) === 'wp:docPr' && hiddenDrawing(x)) { this.hide(e); return; }
    const used = all.find((c) => nameOf(c) === 'mc:Fallback') ?? all.find((c) => nameOf(c) === 'mc:Choice');
    if (used) this.children(used, at);
  }

  private field(e: XmlElement): void {
    if (nameOf(e) === 'w:instrText') { this.out.push(`<w:instrText>${escapeXml(e.textContent ?? '')}</w:instrText>`); return; }
    const type = attrOf(e, 'w:fldCharType') ?? '';
    const box = child(child(e, 'w:ffData'), 'w:checkBox');
    const on = toggle(child(box, 'w:checked') ?? child(box, 'w:default')) === true;
    this.out.push(`<w:fldChar w:fldCharType="${escapeXml(type)}">${box ? `<w:ffData><w:checkBox>${on ? '<w:checked/>' : ''}</w:checkBox></w:ffData>` : ''}</w:fldChar>`);
    if (box) this.seen++;
  }

  /** Something hidden is left out for good. Only the marks of fields stay, or the text after them would be read as part of them. */
  private hide(e: XmlElement): void {
    let content = false;
    let fields = '';
    for (const x of everything(e)) {
      const name = nameOf(x);
      if (name === 'w:fldChar') fields += `<w:fldChar w:fldCharType="${escapeXml(attrOf(x, 'w:fldCharType') ?? '')}"/>`;
      else if (name === 'w:instrText') fields += `<w:instrText>${escapeXml((x.textContent ?? '').replace(/FORMCHECKBOX/g, ''))}</w:instrText>`;
      else if (name === 'w:t' || name === 'pic:pic' || name === 'v:imagedata' || name === 'w:sym') content = true;
    }
    if (content) this.notes.add('hidden');
    if (fields) this.out.push(nameOf(e) === 'w:r' ? `<w:r>${fields}</w:r>` : fields);
  }

  private run(e: XmlElement, at: Place): void {
    const props = child(e, 'w:rPr');
    const id = attrOf(child(props, 'w:rStyle'), 'w:val');
    const style = id === undefined ? null : this.styles.look(id);
    const is = (mark: Mark, name: string) => this.styles.effective(mark, toggle(child(props, name)), style, at.paragraph, at.table);
    if (is('hidden', 'w:vanish')) { this.hide(e); return; }
    const place = attrOf(child(props, 'w:vertAlign'), 'w:val');
    this.out.push('<w:r><w:rPr>', is('bold', 'w:b') ? '<w:b/>' : '', is('italic', 'w:i') ? '<w:i/>' : '', is('underline', 'w:u') ? '<w:u w:val="single"/>' : '',
      is('strike', 'w:strike') ? '<w:strike/>' : '', is('caps', 'w:caps') ? '<w:caps/>' : '', place ? `<w:vertAlign w:val="${escapeXml(place)}"/>` : '', '</w:rPr>');
    this.children(e, at);
    this.out.push('</w:r>');
  }

  private paragraph(e: XmlElement, at: Place): void {
    const props = child(e, 'w:pPr');
    const id = attrOf(child(props, 'w:pStyle'), 'w:val') ?? this.styles.defaultParagraph;
    const paragraph = this.styles.look(id);
    const inside = { ...at, paragraph };
    const start = this.out.length;
    const from = this.seen;
    if (!at.inner && (toggle(child(props, 'w:pageBreakBefore')) ?? paragraph.pageBreakBefore)) this.out.push(PAGE_BREAK);

    const mark = child(props, 'w:rPr');
    const align = attrOf(child(props, 'w:jc'), 'w:val');
    const num = child(props, 'w:numPr');
    const level = attrOf(child(num, 'w:ilvl'), 'w:val');
    const numId = attrOf(child(num, 'w:numId'), 'w:val');
    this.out.push('<w:p><w:pPr>', id ? `<w:pStyle w:val="${escapeXml(id)}"/>` : '', align ? `<w:jc w:val="${escapeXml(align)}"/>` : '',
      level !== undefined || numId !== undefined ? `<w:numPr>${level === undefined ? '' : `<w:ilvl w:val="${escapeXml(level)}"/>`}${numId === undefined ? '' : `<w:numId w:val="${escapeXml(numId)}"/>`}</w:numPr>` : '',
      child(mark, 'w:del') ? '<w:rPr><w:del/></w:rPr>' : '', '</w:pPr>');
    if (this.carried) { this.out.push(`<w:r>${this.carried}</w:r>`); this.carried = ''; }
    const body = this.out.length;
    this.children(e, inside);

    const markStyle = attrOf(child(mark, 'w:rStyle'), 'w:val');
    if (this.seen === from && this.styles.effective('hidden', toggle(child(mark, 'w:vanish')), markStyle === undefined ? null : this.styles.look(markStyle), paragraph, at.table)) {
      // Nothing left and its end is hidden too: Word shows no line and counts no number for it.
      this.carried = (this.out.slice(body).join('').match(/<w:(fldChar|instrText)\b[^>]*>[^<]*(<\/w:\1>)?/g) ?? []).join('');
      this.out.length = start;
    } else this.out.push('</w:p>');
    if (this.breakAfter.has(e)) this.out.push(PAGE_BREAK);
  }

  private table(e: XmlElement, at: Place): void {
    const id = attrOf(child(child(e, 'w:tblPr'), 'w:tblStyle'), 'w:val');
    const table = id === undefined ? null : this.styles.look(id);
    const inside: Place = { ...at, table: table?.marks.hidden || !at.table ? table : at.table, inner: true };
    this.out.push('<w:tbl>');
    for (const row of this.unwrapped(e, 'w:tr')) {
      const props = child(row, 'w:trPr');
      if (child(props, 'w:del')) continue;
      if (toggle(child(props, 'w:hidden')) ?? table?.hiddenRows) { this.hide(row); continue; }
      this.out.push('<w:tr>');
      const before = Math.min(MAX_GRID, Math.floor(Number(attrOf(child(props, 'w:gridBefore'), 'w:val')) || 0));
      if (before > 0) this.out.push(`<w:tc><w:tcPr><w:gridSpan w:val="${before}"/></w:tcPr></w:tc>`); // no paragraph: an empty place, not a cell
      for (const cell of this.unwrapped(row, 'w:tc')) {
        const cellProps = child(cell, 'w:tcPr');
        const span = attrOf(child(cellProps, 'w:gridSpan'), 'w:val');
        const merge = child(cellProps, 'w:vMerge');
        this.out.push('<w:tc><w:tcPr>', span && /^\d{1,4}$/.test(span) ? `<w:gridSpan w:val="${span}"/>` : '', merge ? `<w:vMerge w:val="${attrOf(merge, 'w:val') === 'restart' ? 'restart' : 'continue'}"/>` : '', '</w:tcPr>');
        const start = this.out.length;
        this.children(cell, inside);
        if (this.out.length === start) this.out.push('<w:p/>');
        this.out.push('</w:tc>');
      }
      this.out.push('</w:tr>');
    }
    this.out.push('</w:tbl>');
  }

  /** Rows and cells can stand inside form fields and tracked changes. */
  private *unwrapped(parent: XmlElement, name: string): Generator<XmlElement> {
    for (const e of elements(parent)) {
      const n = nameOf(e);
      if (n === name) yield e;
      else if (n === 'w:sdt') { const c = child(e, 'w:sdtContent'); if (c) yield* this.unwrapped(c, name); }
      else if (n === 'w:customXml' || n === 'w:ins' || n === 'w:moveTo') yield* this.unwrapped(e, name);
    }
  }

  private drawing(e: XmlElement): void {
    for (const frame of elements(e)) {
      const name = nameOf(frame);
      if (name !== 'wp:inline' && name !== 'wp:anchor') continue;
      const about = child(frame, 'wp:docPr');
      if (about && hiddenDrawing(about)) { this.hide(e); continue; }
      const data = child(child(frame, 'a:graphic'), 'a:graphicData');
      const pics = data ? [...everything(data)].filter((x) => nameOf(x) === 'pic:pic') : [];
      for (const pic of pics) {
        const own = child(child(pic, 'pic:nvPicPr'), 'pic:cNvPr');
        if (own && hiddenDrawing(own)) { this.notes.add('hidden'); continue; }
        const alone = pics.length === 1 && pic.parentNode === data; // in a group, the size and what covers what are those of the group
        const link = attrOf(child(about, 'a:hlinkClick'), 'r:id');
        this.picture(alone ? placementOf(pic, child(frame, 'wp:extent')) : null, attrOf(child(child(pic, 'pic:blipFill'), 'a:blip'), 'r:embed'), link);
      }
    }
  }

  /** `mammoth` gets a stand-in with the number of the picture; the picture itself stays in the file it came in. */
  private picture(place: Placement | null, id: string | undefined, link?: string): void {
    const path = id === undefined ? undefined : this.rels.images.get(id);
    const read = place && path ? this.open(path) : undefined;
    const number = this.pictures.push({ place: place ?? {}, ...(read ? { read } : {}) }) - 1;
    this.show(`<wp:inline><wp:docPr title="morph:${number}">${link !== undefined && this.rels.links.has(link) ? `<a:hlinkClick r:id="${escapeXml(link)}"/>` : ''}</wp:docPr><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="morph-picture"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline>`);
  }
}

const hiddenDrawing = (e: XmlElement) => /^(1|true|on)$/i.test(attrOf(e, 'hidden') ?? '');

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const XML = '<?xml version="1.0" encoding="UTF-8"?>';
const relationXml = (all: readonly { id: string; kind: string; target: string; external?: boolean }[]) =>
  `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all.map((r) => `<Relationship Id="${escapeXml(r.id)}" Type="${REL}/${r.kind}" Target="${escapeXml(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`;

export interface Prepared { arrayBuffer: ArrayBuffer; styles: DocxStyles; lists: DocxLists; pictures: Picture[]; notes: Note[] }

export async function prepareDocx(input: ArrayBuffer): Promise<Prepared> {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(input); } catch { throw unreadableDocx(); }
  let budget = MAX_XML_CHARS;
  const read = async (path: string | undefined) => {
    const file = path === undefined ? null : zip.file(path);
    if (!file) return null;
    const text = await file.async('string');
    if ((budget -= text.length) < 0) throw unpackedTooLarge();
    return text;
  };
  const open = (path: string) => { const file = zip.file(path); return file ? () => file.async('uint8array') : undefined; };
  /** The relations of a part: files by kind, web addresses and pictures by id. */
  const relationsOf = async (path: string) => {
    const slash = path.lastIndexOf('/');
    const folder = path.slice(0, slash + 1);
    const parts = new Map<string, string[]>();
    const rels: Relations = { links: new Map(), images: new Map() };
    const xml = await read(`${folder}_rels/${path.slice(slash + 1)}.rels`);
    for (const r of xml === null ? [] : elements(parseXml(xml))) {
      const kind = attrOf(r, 'Type')?.split('/').pop();
      const target = attrOf(r, 'Target');
      const id = attrOf(r, 'Id');
      if (nameOf(r) !== 'rel:Relationship' || !kind || target === undefined) continue;
      const external = attrOf(r, 'TargetMode') === 'External';
      if (kind === 'hyperlink') { if (id !== undefined) rels.links.set(id, target); continue; }
      const file = external ? null : resolve(folder, target);
      if (kind === 'image') { if (id !== undefined) rels.images.set(id, file); } else if (file !== null) parts.set(kind, [...(parts.get(kind) ?? []), file]);
    }
    return { parts, rels };
  };

  const document = (await relationsOf('')).parts.get('officeDocument')?.find((p) => zip.file(p)) ?? 'word/document.xml';
  const { parts, rels } = await relationsOf(document);
  const part = (name: string) => parts.get(name)?.find((p) => zip.file(p)) ?? `word/${name}.xml`;
  const xml = await read(document);
  if (xml === null) throw unreadableDocx();
  const styles = new DocxStyles(await read(part('styles')));
  const lists = new DocxLists(await read(part('numbering')), styles);
  const notes = new Set<Note>();
  const pictures: Picture[] = [];
  const clean = new JSZip();
  const relations: { id: string; kind: string; target: string; external?: boolean }[] = [];
  const save = (name: string, body: string, own: Relations) => {
    clean.file(`word/${name}.xml`, body);
    if (name !== 'document') relations.push({ id: `morph-${name}`, kind: name, target: `${name}.xml` });
    return relationXml([{ id: 'morph-picture', kind: 'image', target: 'media/none.png' }, ...[...own.links].map(([id, target]) => ({ id, kind: 'hyperlink', target, external: true }))]);
  };

  const root = parseXml(xml);
  const body = child(root, 'w:body');
  if (nameOf(root) !== 'w:document' || !body) throw unreadableDocx();
  if (Object.keys(zip.files).some((f) => /\/(charts\/chart|diagrams\/data)[^/]*\.xml$/.test(f))) notes.add('charts');
  const main = new Writer(styles, rels, open, pictures, notes, readSections(root, notes)).write(body);
  const mainRels = save('document', `${XML}<w:document ${NS}><w:body>${main}</w:body></w:document>`, rels);
  for (const [name, one] of [['footnotes', 'footnote'], ['endnotes', 'endnote']] as const) {
    const text = await read(part(name));
    if (text === null) continue;
    const own = (await relationsOf(part(name))).rels;
    const all = [...elements(parseXml(text))].filter((n) => nameOf(n) === `w:${one}` && !/^(separator|continuationSeparator|continuationNotice)$/.test(attrOf(n, 'w:type') ?? ''))
      .map((n) => `<w:${one} w:id="${escapeXml(attrOf(n, 'w:id') ?? '')}">${new Writer(styles, own, open, pictures, notes, new Set()).write(n)}</w:${one}>`);
    clean.file(`word/_rels/${name}.xml.rels`, save(name, `${XML}<w:${name} ${NS}>${all.join('')}</w:${name}>`, own));
  }
  if (!lists.empty) save('numbering', lists.labelledXml(), { links: new Map(), images: new Map() });
  for (const f of [...(parts.get('header') ?? []), ...(parts.get('footer') ?? [])]) {
    const text = await read(f);
    if (text !== null && [...everything(parseXml(text))].some((e) => ['w:t', 'w:drawing', 'w:pict', 'w:fldChar', 'w:fldSimple'].includes(nameOf(e)))) { notes.add('headers'); break; }
  }
  clean.file('_rels/.rels', relationXml([{ id: 'morph', kind: 'officeDocument', target: 'word/document.xml' }]));
  clean.file('word/_rels/document.xml.rels', mainRels.replace('</Relationships>', relationXml(relations).replace(/^.*?<Relationships[^>]*>/, '')));
  return { arrayBuffer: await clean.generateAsync({ type: 'arraybuffer' }), styles, lists, pictures, notes: [...notes] };
}

/** Looks through the whole text once: what will be different, and after which paragraphs a new section starts on a new page. */
function readSections(root: XmlElement, notes: Set<Note>): Set<XmlElement> {
  const sections: { paragraph: XmlElement | null; type: string }[] = [];
  for (const e of everything(root)) {
    const name = nameOf(e);
    if (name === 'm:oMath') notes.add('equations');
    else if (name === 'w:ins' || name === 'w:del' || name === 'w:moveFrom' || name === 'w:moveTo') notes.add('changes');
    else if (name === 'w:sectPr') {
      const parent = e.parentNode as XmlElement;
      if (nameOf(parent) === 'w:sectPrChange') continue; // how the section was before a tracked change
      sections.push({ paragraph: nameOf(parent) === 'w:pPr' ? (parent.parentNode as XmlElement) : null, type: attrOf(child(e, 'w:type'), 'w:val') ?? 'nextPage' });
    }
  }
  const out = new Set<XmlElement>();
  // A section says how it starts itself, but its properties stand at its end.
  for (let i = 0; i + 1 < sections.length; i++) {
    const p = sections[i].paragraph;
    if (p && !/^(continuous|nextColumn)$/.test(sections[i + 1].type)) out.add(p);
  }
  return out;
}

/** The path in the ZIP of a target that stands in a part of `folder`. */
function resolve(folder: string, target: string): string {
  const path: string[] = [];
  for (const p of (target.startsWith('/') ? target : folder + target).split('/')) {
    if (p === '..') path.pop();
    else if (p && p !== '.') path.push(p);
  }
  return path.join('/');
}
