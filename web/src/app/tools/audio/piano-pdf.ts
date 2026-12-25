import type { PDFFont, PDFPage, RGB } from 'pdf-lib';
import { InjectionToken, inject } from '@angular/core';
import { RIGHT_TO_LEFT, cleanText } from '../../shared/pdf/clean-text';
import { embedLiberation, fontFile, fontsUrl, useFontkit } from '../../shared/pdf/pdf-fonts';

/** A4 in points. */
const WIDTH = 595.28;
const HEIGHT = 841.89;
const FOOT_SIZE = 8;
const FOOT_FROM_EDGE = 16;
const TITLE_SIZE = 14;
/** From the top of the page to the line the title stands on. */
const TITLE_FROM_EDGE = 32;
const TITLE_MARGIN = 50;
/** What the staff library draws with. */
const SHAPES = 'path, rect, line, text';

/** `rgb(1, 2, 3)` or `rgba(…)` from the browser, 0 to 1; null for "none" and for what cannot be seen. */
export function parseColor(css: string): [number, number, number] | null {
  const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(css);
  return m && m[4] !== '0' ? [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255] : null;
}

/** A shape as path data; null for text. */
export function pathOf(el: Element): string | null {
  const n = (name: string) => Number(el.getAttribute(name) ?? 0);
  switch (el.tagName) {
    case 'path': return el.getAttribute('d');
    case 'rect': return `M${n('x')} ${n('y')}h${n('width')}v${n('height')}h${-n('width')}Z`;
    case 'line': return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`;
    default: return null;
  }
}

/** A title the font can write, no wider than `maxWidth`. Empty when a letter is missing or when it is read from right to left: no title is better than a broken one. */
export function fitTitle(title: string, canDraw: (cp: number) => boolean, widthOf: (text: string) => number, maxWidth: number): string {
  const { text, replaced } = cleanText(title.slice(0, 300), canDraw);
  const line = text.replace(/\s+/g, ' ').trim();
  if (replaced || RIGHT_TO_LEFT.test(line)) return '';
  if (widthOf(line) <= maxWidth) return line;
  const letters = [...line];
  while (letters.length && widthOf(`${letters.join('').trimEnd()}…`) > maxWidth) letters.pop();
  return `${letters.join('').trimEnd()}…`;
}

/** Every page of sheet music (attached to the document, so that its styles are known) as a page of a PDF: lines and letters, not a picture. `foot` stands at the bottom of each, `name` at the top of the first. */
export async function pagesToPdf(pages: readonly SVGSVGElement[], foot: string, name: string, readFont: () => Promise<Uint8Array>): Promise<Uint8Array<ArrayBuffer>> {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  await useFontkit(pdf);
  const font = await embedLiberation(pdf, await readFont());
  const color = (css: string): RGB | undefined => { const c = parseColor(css); return c ? rgb(...c) : undefined; };
  const letters = new Set(font.getCharacterSet());
  const title = fitTitle(name, (cp) => letters.has(cp), (t) => font.widthOfTextAtSize(t, TITLE_SIZE), WIDTH - 2 * TITLE_MARGIN);
  if (title) pdf.setTitle(title);
  pages.forEach((svg, i) => {
    const page = pdf.addPage([WIDTH, HEIGHT]);
    const box = svg.getBoundingClientRect();
    const scale = Math.min(WIDTH / box.width, HEIGHT / box.height);
    for (const el of svg.querySelectorAll<SVGGraphicsElement>(SHAPES)) draw(page, el, box, scale, font, color);
    if (title && i === 0) page.drawText(title, { x: (WIDTH - font.widthOfTextAtSize(title, TITLE_SIZE)) / 2, y: HEIGHT - TITLE_FROM_EDGE, size: TITLE_SIZE, font, color: rgb(0, 0, 0) });
    const text = `${foot}  ·  ${i + 1} / ${pages.length}`;
    page.drawText(text, { x: (WIDTH - font.widthOfTextAtSize(text, FOOT_SIZE)) / 2, y: FOOT_FROM_EDGE, size: FOOT_SIZE, font, color: rgb(0.35, 0.35, 0.35) });
  });
  return (await pdf.save()) as Uint8Array<ArrayBuffer>;
}

function draw(page: PDFPage, el: SVGGraphicsElement, box: DOMRect, scale: number, font: PDFFont, color: (css: string) => RGB | undefined): void {
  const style = getComputedStyle(el);
  if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return;
  // Where the shape's own zero point is on the page. The library moves and scales evenly, it never turns.
  const m = el.getScreenCTM();
  if (!m) return;
  const x = (m.e - box.left) * scale;
  const y = HEIGHT - (m.f - box.top) * scale;
  const k = m.a * scale;
  if (el.tagName === 'text') {
    const text = el.textContent ?? '';
    const size = parseFloat(style.fontSize) * k;
    const width = font.widthOfTextAtSize(text, size);
    const left = x + Number(el.getAttribute('x') ?? 0) * k - (style.textAnchor === 'middle' ? width / 2 : style.textAnchor === 'end' ? width : 0);
    page.drawText(text, { x: left, y: y - Number(el.getAttribute('y') ?? 0) * k, size, font, color: color(style.fill) });
    return;
  }
  const path = pathOf(el);
  const fill = el.tagName === 'line' ? undefined : color(style.fill);
  const stroke = color(style.stroke);
  if (!path || /NaN|undefined/.test(path) || (!fill && !stroke)) return;
  page.drawSvgPath(path, { x, y, scale: k, color: fill, borderColor: stroke, borderWidth: stroke ? parseFloat(style.strokeWidth) * k : 0 });
}

/** The font of the numbers and words in the PDF. A search for notes loads it too, so that the PDF can be made offline afterwards. */
export interface PianoFont { url: string; read(): Promise<Uint8Array> }
export const PIANO_FONT = new InjectionToken<PianoFont>('PIANO_FONT', { factory: () => { const url = fontsUrl(document.baseURI) + fontFile('sans', 'regular'); return { url, read: () => readFont(url) }; } });

const readFont = async (url: string): Promise<Uint8Array> => {
  const res = await fetch(url, { credentials: 'omit' });
  if (!res.ok || (res.headers.get('content-type') ?? '').startsWith('text/html')) throw new Error('The font for the PDF is not there.');
  return new Uint8Array(await res.arrayBuffer());
};

/** Draws the MusicXML on A4 pages outside the window and turns them into a PDF. */
export type PianoPdf = (doc: Document, draw: (host: HTMLElement) => Promise<void>, foot: string, title: string) => Promise<Uint8Array<ArrayBuffer>>;
export const PIANO_PDF = new InjectionToken<PianoPdf>('PIANO_PDF', {
  factory: () => {
    const font = inject(PIANO_FONT);
    return async (doc, drawPages, foot, title) => {
      const host = doc.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      host.style.cssText = 'position:fixed;left:-20000px;top:0;width:1000px;background:#fff;color:#000';
      doc.body.append(host);
      try {
        await drawPages(host);
        return await pagesToPdf([...host.querySelectorAll('svg')], foot, title, font.read);
      } finally { host.remove(); }
    };
  },
});
