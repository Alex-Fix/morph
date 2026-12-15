import { PageRange, indicesOf } from './page-ranges';

/** The few fields of a pdf.js TextItem that the text assembly needs. */
export interface TextItemLike {
  str: string;
  /** [a, b, c, d, x, y]: y is the baseline position. */
  transform: readonly number[];
  height?: number;
  hasEOL?: boolean;
}

/** At most this many pages per run, to keep memory and time in check. */
export const MAX_PAGES_PER_RUN = 200;
/** Largest canvas we ask the browser for (pixels per page). */
export const MAX_CANVAS_PIXELS = 16_000_000;
const MAX_CANVAS_SIDE = 16_384;
export const JPEG_QUALITY = 0.92;

export type ImageFormat = 'png' | 'jpeg';

/** Text of one page: items joined, with a line break at each end-of-line marker or baseline change. */
export function assemblePageText(items: readonly (TextItemLike | { type?: string })[]): string {
  let out = '';
  let lastY: number | null = null;
  for (const raw of items) {
    if (!('str' in raw) || typeof raw.str !== 'string') continue; // marked-content markers
    const item = raw as TextItemLike;
    const y = item.transform[5];
    if (item.str !== '' && lastY !== null && out !== '' && !out.endsWith('\n')) {
      const tolerance = Math.max(2, (item.height || 0) * 0.5);
      if (Math.abs(y - lastY) > tolerance) out += '\n';
    }
    out += item.str;
    if (item.str !== '') lastY = y;
    if (item.hasEOL && !out.endsWith('\n')) out += '\n';
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function pageSeparator(page: number): string {
  return `--- Page ${page} ---`;
}

export interface PageText {
  page: number;
  text: string;
}

/** All pages as one text with "--- Page N ---" headings. Pages without text keep their heading. */
export function formatDocumentText(pages: readonly PageText[]): string {
  return pages.map((p) => `${pageSeparator(p.page)}\n${p.text}`).join('\n\n') + (pages.length ? '\n' : '');
}

export function hasAnyText(pages: readonly PageText[]): boolean {
  return pages.some((p) => p.text.trim() !== '');
}

export interface PageSelection {
  /** 1-based page numbers, in order, without duplicates. */
  pages: number[];
  /** True when the selection was cut to `max` pages. */
  truncated: boolean;
}

/** Pages to process: every page when `ranges` is null; ranges are clamped to the document and capped at `max`. */
export function selectPages(ranges: readonly PageRange[] | null, pageCount: number, max = MAX_PAGES_PER_RUN): PageSelection {
  const seen = new Set<number>();
  const all: number[] = [];
  const list = ranges ?? [{ from: 1, to: pageCount }];
  for (const r of list) {
    const from = Math.max(1, Math.min(r.from, pageCount));
    const to = Math.max(1, Math.min(r.to, pageCount));
    if (r.from > pageCount || to < from) continue;
    for (const i of indicesOf({ from, to })) {
      if (!seen.has(i + 1)) {
        seen.add(i + 1);
        all.push(i + 1);
      }
    }
  }
  return { pages: all.slice(0, max), truncated: all.length > max };
}

/** The scale to render at: the wanted one, lowered when the page would exceed the pixel or side cap. */
export function renderScale(pageWidth: number, pageHeight: number, wanted: number, maxPixels = MAX_CANVAS_PIXELS): number {
  if (!(pageWidth > 0) || !(pageHeight > 0)) return 1;
  const byPixels = Math.sqrt(maxPixels / (pageWidth * pageHeight));
  const bySide = MAX_CANVAS_SIDE / Math.max(pageWidth, pageHeight);
  return Math.max(0.05, Math.min(wanted, byPixels, bySide));
}

/** Download name of a page image. Never derived from the input file name. */
export function imageName(page: number, format: ImageFormat): string {
  return `page-${page}.${format === 'png' ? 'png' : 'jpg'}`;
}

export function imageMime(format: ImageFormat): string {
  return format === 'png' ? 'image/png' : 'image/jpeg';
}

export const TEXT_FILE_NAME = 'text.txt';
export const ZIP_FILE_NAME = 'pages.zip';
