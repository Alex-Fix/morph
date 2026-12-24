import type { PDFDocument, PDFFont, PDFName } from 'pdf-lib';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { Block, FontKey, LayoutError, PPage, layout } from '../../shared/pdf/layout';
import { RIGHT_TO_LEFT, cleanText, spellOut } from '../../shared/pdf/clean-text';
import { hasMarks, showMarked } from '../../shared/pdf/marks';
import { PdfFamily, embedLiberation, fontFile, measurer, useFontkit } from '../../shared/pdf/pdf-fonts';
import { markdownBlocks } from './markdown-blocks';

export type Source = 'markdown' | 'text';
export type PageSize = 'a4' | 'letter';

export interface PdfOptions {
  source: Source;
  family: PdfFamily;
  size: number;
  page: PageSize;
  pageNumbers: boolean;
}

export interface PdfJob extends PdfOptions { text: string; /** Folder of the font files, with a slash at the end. */ fontsUrl: string }

export interface PdfResult {
  bytes: Uint8Array<ArrayBuffer>;
  pages: number;
  /** Characters the fonts do not have, shown as "?". */
  replaced: number;
  examples: string[];
  /** There is Hebrew in the PDF: its words are readable, but they follow each other from left to right. */
  rtl: boolean;
}

/** What needs a network; the tests put something else in. */
export interface PdfHost { loadFont(url: string): Promise<Uint8Array> }

export const MAX_CHARS = 500_000;
const PAGE: Record<PageSize, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

function mapBlocks(blocks: readonly Block[], fn: (s: string, font: FontKey) => string): Block[] {
  return blocks.map((b) => {
    switch (b.kind) {
      // A heading is drawn in bold, code in it too: the font for code may not be loaded at all.
      case 'heading': return { ...b, runs: b.runs.map((r) => ({ ...r, text: fn(r.text, 'bold') })) };
      case 'paragraph': case 'quote': return { ...b, runs: b.runs.map((r) => ({ ...r, text: fn(r.text, r.font) })) };
      case 'item': return { ...b, marker: fn(b.marker, 'regular'), runs: b.runs.map((r) => ({ ...r, text: fn(r.text, r.font) })) };
      case 'code': return { ...b, lines: b.lines.map((l) => fn(l, 'code')) };
      case 'plain': return { ...b, lines: b.lines.map((l) => fn(l, b.font)) };
      default: return b;
    }
  });
}

/** The font styles `layout` uses for the blocks. The regular one is always needed, for page numbers and list markers. */
function usedFonts(blocks: readonly Block[]): Set<FontKey> {
  const used = new Set<FontKey>(['regular']);
  for (const b of blocks) {
    if (b.kind === 'heading') used.add('bold');
    else if (b.kind === 'quote') for (const r of b.runs) used.add(r.font === 'regular' ? 'italic' : r.font);
    else if (b.kind === 'code') used.add('code');
    else if ('runs' in b) for (const r of b.runs) used.add(r.font);
  }
  return used;
}

type Fonts = ReadonlyMap<FontKey, PDFFont>;

async function liberationFonts(doc: PDFDocument, keys: ReadonlySet<FontKey>, job: PdfJob, host: PdfHost): Promise<Fonts> {
  const files = new Map<string, Promise<PDFFont>>(); // code in a monospace text has the same file as the text
  await useFontkit(doc);
  return new Map(await Promise.all([...keys].map(async (key) => {
    const file = fontFile(job.family, key);
    let font = files.get(file);
    if (!font) files.set(file, (font = host.loadFont(job.fontsUrl + file).then((bytes) => embedLiberation(doc, bytes))));
    return [key, await font] as const;
  })));
}

/** The fonts every PDF reader has. They need no file, but have only the letters of Western European languages. */
async function standardFonts(doc: PDFDocument, keys: ReadonlySet<FontKey>, family: PdfFamily): Promise<Fonts> {
  const { StandardFonts: f } = await import('pdf-lib');
  const [regular, bold, italic, boldItalic] = {
    sans: [f.Helvetica, f.HelveticaBold, f.HelveticaOblique, f.HelveticaBoldOblique],
    serif: [f.TimesRoman, f.TimesRomanBold, f.TimesRomanItalic, f.TimesRomanBoldItalic],
    mono: [f.Courier, f.CourierBold, f.CourierOblique, f.CourierBoldOblique],
  }[family];
  const names = { regular, bold, italic, boldItalic, code: f.Courier };
  return new Map(await Promise.all([...keys].map(async (key) => [key, await doc.embedFont(names[key])] as const)));
}

/** The blocks with only characters the fonts can draw. */
function cleanBlocks(blocks: readonly Block[], fonts: Fonts): { blocks: Block[]; replaced: number; examples: string[]; rtl: boolean } {
  // The styles of a family have the same letters; the font for code has a few signs less than the others.
  const letters = (key: FontKey) => new Set(fonts.get(key)?.getCharacterSet());
  const text = letters('regular');
  const code = letters('code');
  const stats = { replaced: 0, examples: [] as string[], rtl: false };
  const clean = (s: string, font: FontKey) => {
    const r = cleanText(spellOut(s), (cp) => (font === 'code' ? code : text).has(cp));
    stats.replaced += r.replaced;
    stats.rtl ||= RIGHT_TO_LEFT.test(r.text);
    for (const e of r.examples) if (stats.examples.length < 5 && !stats.examples.includes(e)) stats.examples.push(e);
    return r.text;
  };
  return { blocks: mapBlocks(blocks, clean), ...stats };
}

/** Hebrew words apart from the rest: the font library turns a whole piece around when it starts with Hebrew, also numbers and Latin words. */
const pieces = (text: string) => (RIGHT_TO_LEFT.test(text) ? text.match(HEBREW_OR_REST) ?? [] : [text]);
const HEBREW_OR_REST = new RegExp(`${RIGHT_TO_LEFT.source}+|[^${RIGHT_TO_LEFT.source.slice(1)}+`, 'g');

export async function makePdf(o: PdfJob, host: PdfHost): Promise<PdfResult> {
  const input = o.text;
  if (input.trim() === '') throw new ToolError('Write or paste some text first.', 'empty');
  if (input.length > MAX_CHARS) throw new ToolError(`That is too long for this page (limit ${MAX_CHARS.toLocaleString('en')} characters).`, 'too_large');
  const source: Block[] = o.source === 'markdown' ? await markdownBlocks(input) : [{ kind: 'plain', lines: input.split(/\r\n?|\n/), font: 'regular' }];
  if (!source.some((b) => b.kind !== 'rule')) throw new ToolError('There is nothing to print in that text.', 'empty');

  const lib = await import('pdf-lib');
  const { PDFDocument, rgb } = lib;
  let doc = await PDFDocument.create();
  const keys = usedFonts(source);
  let fonts: Fonts;
  let cleaned: ReturnType<typeof cleanBlocks>;
  try {
    fonts = await liberationFonts(doc, keys, o, host);
    cleaned = cleanBlocks(source, fonts);
  } catch (e) {
    if (!(e instanceof ToolError && e.kind === 'assets')) throw e;
    // Offline before the fonts were saved: a text in a Western European language does not need them. The letters are as wide, so the pages are the same.
    doc = await PDFDocument.create(); // the first one can hold some of the fonts
    fonts = await standardFonts(doc, keys, o.family);
    cleaned = cleanBlocks(source, fonts);
    if (cleaned.replaced > 0) throw e;
  }
  const { blocks, ...stats } = cleaned;
  const measure = measurer((key) => fonts.get(key)!);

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
  const ink = rgb(0.1, 0.1, 0.1);
  pages.forEach((pg, i) => {
    const page = doc.addPage([w, h]);
    const names = new Map<FontKey, PDFName>();
    /** `drawText` for a text with marks on its letters. */
    const drawMarked = (text: string, font: FontKey, size: number, x: number, y: number) => {
      const file = fonts.get(font)!;
      let name = names.get(font);
      if (!name) names.set(font, (name = page.node.newFontDictionary(file.name, file.ref)));
      page.pushOperators(
        lib.pushGraphicsState(), lib.beginText(), lib.setFillingRgbColor(ink.red, ink.green, ink.blue), lib.setFontAndSize(name, size), lib.setTextMatrix(1, 0, 0, 1, x, y),
        ...showMarked(file, text, size, lib), lib.endText(), lib.popGraphicsState(),
      );
    };
    for (const l of pg.lines) {
      if (l.bg) page.drawRectangle({ x: l.bg.x, y: h - l.bg.top - l.bg.h, width: l.bg.w, height: l.bg.h, color: grey });
      if (l.bar) page.drawRectangle({ x: l.bar.x, y: h - l.bar.top - l.bar.h, width: 2.5, height: l.bar.h, color: rgb(0.7, 0.7, 0.7) });
      if (l.rule) page.drawLine({ start: { x: l.rule.x, y: h - l.y }, end: { x: l.rule.x + l.rule.w, y: h - l.y }, thickness: 0.8, color: rgb(0.6, 0.6, 0.6) });
      for (const s of l.segs) {
        let x = s.x;
        for (const text of s.text ? pieces(s.text) : []) {
          if (hasMarks(text)) drawMarked(text, s.font, s.size, x, h - l.y);
          else page.drawText(text, { x, y: h - l.y, size: s.size, font: fonts.get(s.font)!, color: ink });
          x += measure(text, s.font, s.size);
        }
      }
    }
    if (o.pageNumbers) {
      const label = `${i + 1} / ${pages.length}`;
      const lw = measure(label, 'regular', 9);
      page.drawText(label, { x: (w - lw) / 2, y: 30, size: 9, font: fonts.get('regular')!, color: rgb(0.45, 0.45, 0.45) });
    }
  });
  const bytes = new Uint8Array(await doc.save()) as Uint8Array<ArrayBuffer>;
  return { bytes, pages: pages.length, ...stats };
}
