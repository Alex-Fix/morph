import type { PDFFont, PDFImage, PDFPage } from 'pdf-lib';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { cleanText } from '../../shared/pdf/clean-text';
import { FontKey, LayoutError, PPage, SCRIPT_RISE, Seg, layout } from '../../shared/pdf/layout';
import { BuiltBlocks, DocxNode, DocxRoot, Note, TooLongError, buildBlocks, findImages, mapText, usedFonts } from './docx-blocks';
import { readDocx, unreadableDocx } from './docx-file';
import { Picture, Placement, pictureIndex, prepareDocx } from './docx-prepare';
import { mammothApi } from './mammoth-api';
import { WordFamily, fontFile } from './pdf-fonts';
import { PictureType, cleanJpeg, cleanPng, readPicture } from './picture-bytes';

export interface WordPdfOptions { page: 'a4' | 'letter'; family: WordFamily; pageNumbers: boolean }
export interface WordPdfJob extends WordPdfOptions { blob: Blob; /** Folder of the font files, with a slash at the end. */ fontsUrl: string }
export interface WordPdfResult {
  bytes: Uint8Array<ArrayBuffer>;
  pages: number;
  /** Characters the fonts do not have, shown as "?". */
  replaced: number;
  examples: string[];
  missingPictures: number;
  notes: Note[];
}

/** What needs a browser; the tests put something else in. */
export interface WordPdfHost {
  loadFont(url: string): Promise<Uint8Array>;
  /** Cuts and turns a picture for good, so the part that was cut off is not in the PDF. Null when this browser cannot. */
  redraw(bytes: Uint8Array, type: PictureType, how: Pick<Placement, 'crop' | 'turn'>): Promise<Uint8Array | null>;
}

const PAGE = { a4: [595.28, 841.89], letter: [612, 792] } as const;
const MARGIN = 56;
const TEXT_SIZE = 11;
const PX_TO_PT = 0.75;
/** A PNG is unpacked in memory (4 bytes for each pixel), a JPEG is not. */
const MAX_PIXELS = 40_000_000;
const MAX_PNG_PIXELS_IN_ALL = 100_000_000;
const MAX_PICTURE_BYTES_IN_ALL = 200 * 1024 * 1024;

const tooLong = () => new ToolError('This document is too long for one PDF.', 'too_large');

export async function docxToPdf(job: WordPdfJob, host: WordPdfHost, progress: (fraction: number) => void = () => undefined): Promise<WordPdfResult> {
  try {
    return await convert(job, host, progress);
  } catch (e) {
    if (e instanceof ToolError) throw e;
    throw new ToolError('This document could not be turned into a PDF.', 'convert_failed'); // the messages of the libraries can quote the document
  }
}

async function convert(job: WordPdfJob, host: WordPdfHost, progress: (fraction: number) => void): Promise<WordPdfResult> {
  const input = await readDocx(job.blob);
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  progress(0.1);

  let built: BuiltBlocks;
  let early: Note[];
  const images = new Map<number, PDFImage>();
  try {
    const prepared = await prepareDocx(input);
    early = prepared.notes;
    const doc = await readModel(prepared.arrayBuffer);
    progress(0.3);
    const placed = await embedPictures(pdf, findImages(doc), prepared.pictures, images, host);
    built = buildBlocks(doc, prepared.styles, prepared.lists, placed);
  } catch (e) {
    if (e instanceof ToolError) throw e;
    if (e instanceof TooLongError) throw tooLong();
    throw unreadableDocx();
  }
  if (!built.blocks.some((b) => b.kind !== 'rule' && b.kind !== 'pageBreak')) throw new ToolError('There is no text or picture in this document.', 'empty');
  progress(0.5);

  const fontkit = (await import('@pdf-lib/fontkit')).default;
  pdf.registerFontkit(fontkit as unknown as Parameters<typeof pdf.registerFontkit>[0]);
  const fonts = new Map<FontKey, PDFFont>();
  // Without ligatures, a line is as wide as its letters together. Only the letters used go into the file.
  const load = async (key: FontKey) => { fonts.set(key, await pdf.embedFont(await host.loadFont(job.fontsUrl + fontFile(job.family, key)), { subset: true, features: { liga: false, clig: false } })); };
  await load('regular');
  const drawable = new Set(fonts.get('regular')!.getCharacterSet());
  let replaced = 0;
  const examples: string[] = [];
  const blocks = mapText(built.blocks, (s) => {
    const r = cleanText(s.replace(/\u2011/g, '-').replace(/☐/g, '[ ]').replace(/[☑☒]/g, '[x]'), (cp) => drawable.has(cp), true);
    replaced += r.replaced;
    for (const e of r.examples) if (examples.length < 5 && !examples.includes(e)) examples.push(e);
    return r.text;
  });
  await Promise.all([...usedFonts(blocks)].filter((k) => !fonts.has(k)).map(load));
  progress(0.6);

  const widths = new Map<string, number>();
  const measure = (t: string, font: FontKey, size: number) => {
    let sum = 0;
    for (const ch of t) {
      const key = `${font}${ch}`;
      let w = widths.get(key);
      if (w === undefined) widths.set(key, (w = fonts.get(font)!.widthOfTextAtSize(ch, 1)));
      sum += w;
    }
    return sum * size;
  };
  const [width, height] = PAGE[job.page];
  let pages: PPage[];
  try {
    pages = layout(blocks, { width, height, margin: MARGIN, size: TEXT_SIZE, footer: job.pageNumbers, measure, glue: true });
  } catch (e) {
    if (e instanceof LayoutError) throw new ToolError('This would be more than 500 pages. Try a shorter document.', 'too_many_pages');
    throw e;
  }
  progress(0.7);

  pdf.setTitle('Document');
  pdf.setProducer('Morph');
  pdf.setCreator('Morph');
  const draw = await drawer(fonts, images, measure);
  pages.forEach((p, i) => {
    draw(pdf.addPage([width, height]), p, job.pageNumbers ? `${i + 1} / ${pages.length}` : null);
    if (i % 20 === 0) progress(0.7 + (0.2 * i) / pages.length);
  });
  const bytes = new Uint8Array(await pdf.save()) as Uint8Array<ArrayBuffer>;
  return { bytes, pages: pages.length, replaced, examples, missingPictures: built.missing, notes: [...new Set([...early, ...built.notes])] };
}

/** `mammoth` is asked for HTML of an empty document; the hook gets the real one. */
async function readModel(arrayBuffer: ArrayBuffer): Promise<DocxRoot> {
  const mammoth = mammothApi(await import('mammoth'));
  let model: DocxRoot | undefined;
  const transformDocument = (doc: DocxRoot) => {
    model = doc;
    return { ...doc, children: [] };
  };
  // The browser build reads `arrayBuffer`, the Node one (the tests) `buffer`.
  await mammoth.convertToHtml({ arrayBuffer, buffer: arrayBuffer } as unknown as { arrayBuffer: ArrayBuffer }, { transformDocument } as Parameters<typeof mammoth.convertToHtml>[1]);
  if (!model) throw unreadableDocx();
  return model;
}

/** Puts every picture that can be shown into the PDF, each file once. */
async function embedPictures(pdf: import('pdf-lib').PDFDocument, nodes: readonly DocxNode[], pictures: readonly Picture[], images: Map<number, PDFImage>, host: WordPdfHost): Promise<Map<DocxNode, { id: number; w: number; h: number }>> {
  const placed = new Map<DocxNode, { id: number; w: number; h: number }>();
  const seen: { raw: Uint8Array; how: string; id: number; w: number; h: number }[] = [];
  let bytesLeft = MAX_PICTURE_BYTES_IN_ALL;
  let pixelsLeft = MAX_PNG_PIXELS_IN_ALL;
  for (const node of nodes) {
    const { place, read } = pictures[pictureIndex(node.altText) ?? -1] ?? {};
    if (!place || !read || bytesLeft <= 0) continue;
    try {
      const raw = await read();
      bytesLeft -= raw.length;
      const how = JSON.stringify([place.crop, place.turn]);
      let entry = seen.find((s) => s.how === how && s.raw.length === raw.length && s.raw.every((x, i) => x === raw[i]));
      if (!entry) {
        const info = readPicture(raw);
        if (!info || info.w * info.h > MAX_PIXELS) continue;
        let bytes = info.type === 'jpeg' ? cleanJpeg(raw) : cleanPng(raw);
        if (!bytes) continue;
        let { w, h } = info;
        if (place.crop || place.turn) {
          bytes = await host.redraw(bytes, info.type, place);
          const now = bytes && readPicture(bytes);
          if (!bytes || !now) continue;
          ({ w, h } = now);
        }
        if (info.type === 'png' && (pixelsLeft -= w * h) < 0) continue;
        const image = info.type === 'png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
        const id = images.size;
        images.set(id, image);
        seen.push((entry = { raw, how, id, w: w * PX_TO_PT, h: h * PX_TO_PT }));
      }
      const side = place.turn === 90 || place.turn === 270;
      const [w, h] = place.w && place.h ? (side ? [place.h, place.w] : [place.w, place.h]) : [entry.w, entry.h];
      placed.set(node, { id: entry.id, w, h });
    } catch {
      // A damaged or missing picture: it is counted as left out.
    }
  }
  return placed;
}

async function drawer(fonts: ReadonlyMap<FontKey, PDFFont>, images: ReadonlyMap<number, PDFImage>, measure: (t: string, f: FontKey, size: number) => number) {
  const { PDFName, PDFString, beginText, endText, rgb, setFillingRgbColor, setFontAndSize, setTextMatrix, showText } = await import('pdf-lib');
  const ink = rgb(0.1, 0.1, 0.1);
  const link = rgb(0.02, 0.33, 0.7);
  const grey = rgb(0.6, 0.6, 0.6);
  const actions = new Map<string, import('pdf-lib').PDFRef>(); // each address once: a link can be on thousands of pieces

  return (page: PDFPage, content: PPage, label: string | null) => {
    const top = page.getHeight();
    const names = new Map<FontKey, import('pdf-lib').PDFName>();
    const nameOf = (key: FontKey) => {
      let n = names.get(key);
      if (!n) names.set(key, (n = page.node.newFontDictionary(`F-${key}`, fonts.get(key)!.ref)));
      return n;
    };
    const text = (s: Pick<Seg, 'text' | 'font' | 'size' | 'x'>, y: number, c = ink) =>
      page.pushOperators(beginText(), setFillingRgbColor(c.red, c.green, c.blue), setFontAndSize(nameOf(s.font), s.size), setTextMatrix(1, 0, 0, 1, s.x, y), showText(fonts.get(s.font)!.encodeText(s.text)), endText());

    for (const p of content.pictures ?? []) page.drawImage(images.get(p.id)!, { x: p.x, y: top - p.top - p.h, width: p.w, height: p.h });
    for (const b of content.boxes ?? []) page.drawRectangle({ x: b.x, y: top - b.top - b.h, width: b.w, height: b.h, borderWidth: 0.6, borderColor: grey });
    for (const l of content.lines) {
      const y = top - l.y;
      if (l.rule) page.drawLine({ start: { x: l.rule.x, y }, end: { x: l.rule.x + l.rule.w, y }, thickness: 0.8, color: grey });
      for (const s of l.segs) {
        if (!s.text) continue;
        const at = y + (s.script ? SCRIPT_RISE[s.script] * TEXT_SIZE : 0);
        const color = s.link ? link : ink;
        text(s, at, color);
        const w = s.w ?? measure(s.text, s.font, s.size);
        const across = (up: number) => page.drawLine({ start: { x: s.x, y: at + up * s.size }, end: { x: s.x + w, y: at + up * s.size }, thickness: s.size * 0.055, color });
        if (s.underline || s.link) across(-0.13);
        if (s.strike) across(0.28);
        if (s.link) {
          const ctx = page.doc.context;
          let action = actions.get(s.link);
          if (!action) {
            const uri = ctx.obj({ Type: 'Action', S: 'URI' });
            uri.set(PDFName.of('URI'), PDFString.of(s.link)); // checked and escaped by safeLink
            actions.set(s.link, (action = ctx.register(uri)));
          }
          page.node.addAnnot(ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [s.x, at - s.size * 0.25, s.x + w, at + s.size * 0.9], Border: [0, 0, 0], A: action })));
        }
      }
    }
    if (label) text({ text: label, font: 'regular', size: 9, x: (page.getWidth() - measure(label, 'regular', 9)) / 2 }, 30, rgb(0.45, 0.45, 0.45));
  };
}
