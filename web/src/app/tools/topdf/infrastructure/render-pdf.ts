import { ToolError } from '../../../core/tool-runner/tool-runner';
import { Block, FontKey, LayoutError, PPage, layout } from '../domain/layout';
import { markdownBlocks } from './markdown-blocks';

export type Source = 'markdown' | 'text';
export type Family = 'sans' | 'serif' | 'mono';
export type PageSize = 'a4' | 'letter';

export interface PdfOptions {
  source: Source;
  family: Family;
  size: number;
  page: PageSize;
  pageNumbers: boolean;
}

export interface PdfResult { bytes: Uint8Array<ArrayBuffer>; pages: number; replaced: number; examples: string[] }

export const MAX_CHARS = 500_000;
const PAGE: Record<PageSize, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

/** Clears characters the PDF's built-in fonts cannot draw, counting what was replaced. */
export function cleanText(text: string, canDraw: (cp: number) => boolean): { text: string; replaced: number; examples: string[] } {
  let replaced = 0;
  const examples: string[] = [];
  let out = '';
  for (const ch of text.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, '    ')) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0xa0 || cp === 0x202f || cp === 0x2007) out += ' ';
    else if (ch === '\n' || (cp >= 0x20 && cp !== 0x7f && cp !== 0xad && canDraw(cp))) out += ch;
    else if (cp === 0xad || cp === 0x200b || cp === 0x200d || cp === 0xfe0f || (cp >= 0x200e && cp <= 0x200f) || cp < 0x20 || cp === 0x7f) continue;
    else {
      out += '?';
      replaced++;
      if (examples.length < 5 && !examples.includes(ch)) examples.push(ch);
    }
  }
  return { text: out, replaced, examples };
}

function mapBlocks(blocks: Block[], fn: (s: string) => string): Block[] {
  return blocks.map((b) => {
    switch (b.kind) {
      case 'heading': case 'paragraph': case 'quote': return { ...b, runs: b.runs.map((r) => ({ ...r, text: fn(r.text) })) };
      case 'item': return { ...b, marker: fn(b.marker), runs: b.runs.map((r) => ({ ...r, text: fn(r.text) })) };
      case 'code': case 'plain': return { ...b, lines: b.lines.map(fn) };
      default: return b;
    }
  });
}

export async function makePdf(input: string, o: PdfOptions): Promise<PdfResult> {
  if (input.trim() === '') throw new ToolError('Write or paste some text first.', 'empty');
  if (input.length > MAX_CHARS) throw new ToolError(`That is too long for this page (limit ${MAX_CHARS.toLocaleString('en')} characters).`, 'too_large');
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const f = StandardFonts;
  const set = {
    sans: [f.Helvetica, f.HelveticaBold, f.HelveticaOblique, f.HelveticaBoldOblique],
    serif: [f.TimesRoman, f.TimesRomanBold, f.TimesRomanItalic, f.TimesRomanBoldItalic],
    mono: [f.Courier, f.CourierBold, f.CourierOblique, f.CourierBoldOblique],
  }[o.family];
  const fonts: Record<FontKey, Awaited<ReturnType<typeof doc.embedFont>>> = {
    regular: await doc.embedFont(set[0]), bold: await doc.embedFont(set[1]), italic: await doc.embedFont(set[2]),
    boldItalic: await doc.embedFont(set[3]), code: await doc.embedFont(f.Courier),
  };
  const drawable = new Set(fonts.regular.getCharacterSet());
  const stats = { replaced: 0, examples: [] as string[] };
  const clean = (s: string) => {
    const r = cleanText(s, (cp) => drawable.has(cp));
    stats.replaced += r.replaced;
    for (const e of r.examples) if (stats.examples.length < 5 && !stats.examples.includes(e)) stats.examples.push(e);
    return r.text;
  };

  // Widths are the sum of each character's width, because drawText does not apply kerning pairs.
  const widths = new Map<string, number>();
  const measure = (t: string, font: FontKey, size: number) => {
    let sum = 0;
    for (const ch of t) {
      const key = `${font}${ch}`;
      let cw = widths.get(key);
      if (cw === undefined) {
        cw = fonts[font].widthOfTextAtSize(ch, 1);
        widths.set(key, cw);
      }
      sum += cw;
    }
    return sum * size;
  };

  let blocks: Block[];
  if (o.source === 'markdown') blocks = mapBlocks(await markdownBlocks(input), clean);
  else blocks = [{ kind: 'plain', lines: clean(input).split('\n'), font: 'regular' }];

  if (!blocks.some((b) => b.kind !== 'rule')) throw new ToolError('There is nothing to print in that text.', 'empty');
  const [w, h] = PAGE[o.page];
  let pages: PPage[];
  try {
    pages = layout(blocks, { width: w, height: h, margin: 56, size: o.size, footer: o.pageNumbers, measure });
  } catch (e) {
    if (e instanceof LayoutError) throw new ToolError(e.message, 'too_many_pages');
    throw e;
  }

  const heading = blocks.find((b) => b.kind === 'heading');
  doc.setTitle(heading && heading.kind === 'heading' ? heading.runs.map((r) => r.text).join('').slice(0, 120) : 'Document');
  doc.setProducer('Morph');
  doc.setCreator('Morph');
  const grey = rgb(0.94, 0.94, 0.94);
  pages.forEach((pg, i) => {
    const page = doc.addPage([w, h]);
    for (const l of pg.lines) {
      if (l.bg) page.drawRectangle({ x: l.bg.x, y: h - l.bg.top - l.bg.h, width: l.bg.w, height: l.bg.h, color: grey });
      if (l.bar) page.drawRectangle({ x: l.bar.x, y: h - l.bar.top - l.bar.h, width: 2.5, height: l.bar.h, color: rgb(0.7, 0.7, 0.7) });
      if (l.rule) page.drawLine({ start: { x: l.rule.x, y: h - l.y }, end: { x: l.rule.x + l.rule.w, y: h - l.y }, thickness: 0.8, color: rgb(0.6, 0.6, 0.6) });
      for (const s of l.segs) if (s.text) page.drawText(s.text, { x: s.x, y: h - l.y, size: s.size, font: fonts[s.font], color: rgb(0.1, 0.1, 0.1) });
    }
    if (o.pageNumbers) {
      const label = `${i + 1} / ${pages.length}`;
      const lw = fonts.regular.widthOfTextAtSize(label, 9);
      page.drawText(label, { x: (w - lw) / 2, y: 30, size: 9, font: fonts.regular, color: rgb(0.45, 0.45, 0.45) });
    }
  });
  const bytes = new Uint8Array(await doc.save()) as Uint8Array<ArrayBuffer>;
  return { bytes, pages: pages.length, ...stats };
}
