/** Turns the document model of `mammoth` into the blocks of the page layout. Pure. */
import { RIGHT_TO_LEFT } from '../../shared/pdf/clean-text';
import { Block, Cell, FontKey, Marks, Run } from '../../shared/pdf/layout';
import { DocxLists, DocxStyles, readAlign } from './docx-styles';

/** The part of the model that is used here. Every field can be missing: the document is untrusted. */
export interface DocxNode {
  type: string;
  children?: DocxNode[];
  value?: string;
  styleId?: string | null;
  numbering?: { paragraphStyleId?: string } | null;
  alignment?: string | null;
  isBold?: boolean;
  isItalic?: boolean;
  isUnderline?: boolean;
  isStrikethrough?: boolean;
  isAllCaps?: boolean;
  verticalAlignment?: string;
  href?: string;
  breakType?: string;
  checked?: boolean;
  noteType?: string;
  noteId?: string;
  colSpan?: number;
  rowSpan?: number;
  altText?: string | null;
}
export interface DocxRoot { children: DocxNode[]; notes?: { resolve(ref: DocxNode): { body?: DocxNode[] } | null } }

/** What the page tells the person about things that are not in the PDF, or not the same. */
export type Note = 'headers' | 'charts' | 'equations' | 'hidden' | 'comments' | 'changes' | 'numbers' | 'rtl' | 'boxes';

export const MAX_TEXT = 3_000_000;
const MAX_NODES = 400_000;
const MAX_TABLE_DEPTH = 6;

export class TooLongError extends Error {}

/** `missing` counts the pictures of the document that are not in the PDF. */
export interface BuiltBlocks { blocks: Block[]; notes: Set<Note>; missing: number }

/** Only links that open a page or a mail program. Anything else (scripts, files on the author's computer) stays text. */
export function safeLink(href: string | undefined): string | undefined {
  if (!href || href.length > 2000) return undefined;
  let url: URL;
  try { url = new URL(href.trim()); } catch { return undefined; }
  if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) return undefined;
  // Brackets and backslashes would end the text of the address inside the PDF.
  const text = url.href.replace(/[^\x21-\x7e]/g, encodeURIComponent).replace(/[()\\<>]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return /^[\x21-\x7e]+$/.test(text) ? text : undefined;
}

interface Look extends Marks { bold: boolean; italic: boolean; caps: boolean }
type Piece = Run | { image: DocxNode } | 'page';

const fontFor = (l: Look): FontKey => (l.bold && l.italic ? 'boldItalic' : l.bold ? 'bold' : l.italic ? 'italic' : 'regular');
const same = (a: Run, b: Run) => a.font === b.font && !a.underline === !b.underline && !a.strike === !b.strike && a.script === b.script && a.link === b.link;

/** `pictures` holds the pictures that can be shown, with their number and size in points. */
export function buildBlocks(doc: DocxRoot, styles: DocxStyles, lists: DocxLists, pictures: ReadonlyMap<DocxNode, { id: number; w: number; h: number }>): BuiltBlocks {
  const notes = new Set<Note>();
  const footnotes: DocxNode[] = [];
  const noteNumbers = new Map<string, number>();
  const links = new Map<string, string | undefined>();
  let chars = 0;
  let missing = 0;
  let nodes = 0;
  const spend = (n: number) => { if ((chars += n) > MAX_TEXT) throw new TooLongError(); };
  const count = () => { if (++nodes > MAX_NODES) throw new TooLongError(); };

  function pieces(children: readonly DocxNode[] | undefined, look: Look, out: Piece[]): void {
    const text = (s: string, extra: Marks = {}) => {
      spend(s.length);
      if (RIGHT_TO_LEFT.test(s)) notes.add('rtl');
      const { bold: _b, italic: _i, caps, ...marks } = look;
      const run: Run = { text: caps ? s.toUpperCase() : s, font: fontFor(look), ...marks, ...extra };
      // Word cuts text into many runs; joined again, a line never breaks inside a word.
      const last = out[out.length - 1];
      if (last && typeof last === 'object' && 'text' in last && same(last, run)) last.text += run.text;
      else out.push(run);
    };
    for (const n of children ?? []) {
      count();
      switch (n.type) {
        case 'text': text(n.value ?? ''); break;
        case 'tab': text('\t'); break;
        case 'checkbox': text(n.checked ? '☒' : '☐'); break;
        case 'break':
          if (n.breakType === 'page') out.push('page');
          else text('\n');
          break;
        case 'image': out.push({ image: n }); break;
        case 'run': {
          // `prepareDocx` worked out what the styles add, and left hidden text out.
          const inner: Look = { bold: !!n.isBold, italic: !!n.isItalic, caps: !!n.isAllCaps, ...(look.link ? { link: look.link } : {}) };
          if (n.isUnderline) inner.underline = true;
          if (n.isStrikethrough) inner.strike = true;
          if (n.verticalAlignment === 'superscript') inner.script = 'super';
          else if (n.verticalAlignment === 'subscript') inner.script = 'sub';
          pieces(n.children, inner, out);
          break;
        }
        case 'hyperlink': {
          const href = n.href ?? '';
          let link = links.get(href);
          if (link === undefined && !links.has(href)) links.set(href, (link = safeLink(href)));
          pieces(n.children, link ? { ...look, link } : look, out);
          break;
        }
        case 'noteReference': {
          const key = `${n.noteType}-${n.noteId}`;
          let number = noteNumbers.get(key);
          if (number === undefined) {
            if (!doc.notes?.resolve(n)) break;
            footnotes.push(n);
            noteNumbers.set(key, (number = footnotes.length));
          }
          text(String(number), { script: 'super' });
          break;
        }
        case 'commentReference': notes.add('comments'); break;
        default: if (n.children) pieces(n.children, look, out);
      }
    }
  }

  function paragraph(p: DocxNode, out: Block[], ownMarker?: string): void {
    const styleId = styles.fromShort(p.styleId);
    const style = styles.look(styleId);
    const parts: Piece[] = [];
    pieces(p.children, { bold: false, italic: false, caps: false }, parts);
    const number = lists.next(p.numbering?.paragraphStyleId, styleId);
    if (number) spend(number.text.length);
    const wanted = readAlign(p.alignment) ?? style.align;
    const align = wanted === 'left' ? undefined : wanted;
    const place = align ? { align } : {};
    let marker = ownMarker ?? number?.text;
    let listed = marker !== undefined;
    let runs: Run[] = [];
    let empty = true; // nothing of this paragraph was put out yet
    const flush = () => {
      const blank = !runs.some((r) => r.text.trim() !== '');
      if (blank && !(listed && marker)) { runs = []; return; }
      if (blank) runs = [];
      if (style.heading !== null) {
        out.push({ kind: 'heading', level: Math.min(style.heading, 6), runs: marker ? [{ text: `${marker} `, font: 'bold' }, ...runs] : runs, ...place });
      } else if (listed) out.push({ kind: 'item', depth: number?.level ?? 0, marker: marker ?? '', runs, ...place });
      else out.push({ kind: 'paragraph', runs, ...place });
      marker = marker === undefined ? undefined : '';
      listed = marker !== undefined;
      runs = [];
      empty = false;
    };
    for (const part of parts) {
      if (part === 'page') {
        // A break in front of the text: the number goes with the text.
        if (runs.some((r) => r.text.trim() !== '')) flush();
        else runs = [];
        out.push({ kind: 'pageBreak' });
        empty = false;
      } else if ('image' in part) {
        const picture = pictures.get(part.image);
        flush();
        if (!picture) missing++;
        else out.push({ kind: 'picture', ...picture, ...(align && align !== 'justify' ? { align } : {}) });
        empty = false;
      } else runs.push(part);
    }
    flush();
    if (empty) out.push({ kind: 'paragraph', runs: [] }); // people use empty lines as space
  }

  function table(t: DocxNode, out: Block[], depth: number): void {
    const rows: Cell[][] = [];
    const open: number[] = []; // for each column, how many more rows the cell above covers
    let cols = 0;
    for (const row of t.children ?? []) {
      count();
      if (row.type !== 'tableRow') continue;
      const cells: Cell[] = [];
      let col = 0;
      for (const c of row.children ?? []) {
        count();
        if (c.type !== 'tableCell') continue;
        while (open[col] > 0) col++;
        const colSpan = Math.min(63, Math.max(1, Math.floor(c.colSpan ?? 1) || 1));
        const rowSpan = Math.max(1, Math.floor(c.rowSpan ?? 1) || 1);
        // `prepareDocx` puts a cell without paragraphs where a row starts further to the right.
        if (c.children?.length) {
          const inner: Block[] = [];
          body(c.children, inner, depth + 1);
          cells.push({ col, colSpan, rowSpan, blocks: trim(inner) });
        }
        for (let i = col; i < col + colSpan; i++) open[i] = rowSpan;
        col += colSpan;
        nodes += colSpan;
      }
      for (let i = 0; i < open.length; i++) if (open[i] > 0) open[i]--;
      cols = Math.max(cols, col);
      rows.push(cells);
    }
    if (cols > 0) out.push({ kind: 'table', cols, rows });
  }

  function body(children: readonly DocxNode[] | undefined, out: Block[], depth: number): void {
    for (const n of children ?? []) {
      count();
      if (n.type === 'paragraph') paragraph(n, out);
      else if (n.type === 'table' && depth < MAX_TABLE_DEPTH) table(n, out, depth);
      else if (n.type === 'table') for (const row of n.children ?? []) for (const c of row.children ?? []) body(c.children, out, depth);
      else if (n.type !== 'bookmarkStart') paragraph({ type: 'paragraph', children: [n] }, out);
    }
  }

  const out: Block[] = [];
  body(doc.children, out, 0);
  let blocks = trim(out);
  // Footnotes and endnotes stand at the end. A note can refer to another one, so the list may grow while it is read.
  for (let i = 0; i < footnotes.length; i++) {
    if (i === 0) blocks = [...blocks, { kind: 'rule' }];
    const inner: Block[] = [];
    (doc.notes?.resolve(footnotes[i])?.body ?? []).forEach((n, k) => (n.type === 'paragraph' && k === 0 ? paragraph(n, inner, `${i + 1}`) : body([n], inner, 0)));
    for (const b of trim(inner)) blocks.push(b);
  }
  if (lists.approximate) notes.add('numbers');
  return { blocks, notes, missing };
}

/** Without empty paragraphs and page breaks at the end: they would only make an empty page. */
function trim(blocks: Block[]): Block[] {
  let end = blocks.length;
  while (end > 0 && (blocks[end - 1].kind === 'pageBreak' || (blocks[end - 1].kind === 'paragraph' && (blocks[end - 1] as { runs: Run[] }).runs.length === 0))) end--;
  return blocks.slice(0, end);
}

/** Every picture in the text of the document, in reading order. Pictures in footnotes are not used. */
export function findImages(doc: DocxRoot): DocxNode[] {
  const out: DocxNode[] = [];
  const walk = (nodes: readonly DocxNode[] | undefined) => {
    for (const n of nodes ?? []) {
      if (n.type === 'image') out.push(n);
      else walk(n.children);
    }
  };
  walk(doc.children);
  return out;
}

/** Applies `fn` to every text, also inside tables. */
export function mapText(blocks: readonly Block[], fn: (s: string) => string): Block[] {
  return blocks.map((b): Block => {
    switch (b.kind) {
      case 'heading': case 'paragraph': case 'quote': return { ...b, runs: b.runs.map((r) => ({ ...r, text: fn(r.text) })) };
      case 'item': return { ...b, marker: fn(b.marker), runs: b.runs.map((r) => ({ ...r, text: fn(r.text) })) };
      case 'table': return { ...b, rows: b.rows.map((row) => row.map((c) => ({ ...c, blocks: mapText(c.blocks, fn) }))) };
      default: return b;
    }
  });
}

/** The font styles the blocks need. */
export function usedFonts(blocks: readonly Block[], out = new Set<FontKey>()): Set<FontKey> {
  for (const b of blocks) {
    if (b.kind === 'heading') out.add('bold');
    else if (b.kind === 'table') for (const row of b.rows) for (const c of row) usedFonts(c.blocks, out);
    else if ('runs' in b) for (const r of b.runs) out.add(r.font);
  }
  return out;
}
