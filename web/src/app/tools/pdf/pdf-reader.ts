import type * as Pdfjs from 'pdfjs-dist';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { pdfFontsUrl } from './pdf-assets';
import { ImageFormat, JPEG_QUALITY, PageText, assemblePageText, imageMime, renderScale } from './pdf-text';

/** The pdf.js module. Only ever imported dynamically, so it stays out of the first download. */
export type PdfjsModule = typeof Pdfjs;

export interface OpenPdf {
  doc: Pdfjs.PDFDocumentProxy;
  /** Frees the document and its worker-side data. Call it when done, also after an error. */
  close(): Promise<void>;
}

/** Turns a pdf.js failure into a message that names neither the file nor its content. */
export function readerError(e: unknown): ToolError {
  const name = (e as { name?: string } | null)?.name;
  if (name === 'PasswordException') return new ToolError('This PDF is password-protected. Remove the password and try again.', 'pdf_encrypted');
  if (name === 'InvalidPDFException' || name === 'FormatError' || name === 'MissingPDFException') return new ToolError('This file is not a valid PDF, or it is damaged.', 'pdf_invalid');
  return new ToolError('Could not read this PDF.', 'pdf_read');
}

export async function openPdf(pdfjs: PdfjsModule, data: Uint8Array): Promise<OpenPdf> {
  const task = pdfjs.getDocument({ data, useWasm: false, useSystemFonts: false, enableXfa: false, standardFontDataUrl: pdfFontsUrl() });
  try {
    const doc = await task.promise;
    return { doc, close: () => task.destroy() };
  } catch (e) {
    await task.destroy().catch(() => undefined);
    throw readerError(e);
  }
}

export interface Progress {
  (done: number, total: number, page: number): void;
}

function check(signal?: AbortSignal) {
  if (signal?.aborted) throw new ToolAbortedError();
}

/** Text of the given 1-based pages. */
export async function extractText(doc: Pdfjs.PDFDocumentProxy, pages: readonly number[], onProgress?: Progress, signal?: AbortSignal): Promise<PageText[]> {
  const out: PageText[] = [];
  for (const [i, n] of pages.entries()) {
    check(signal);
    onProgress?.(i, pages.length, n);
    const page = await doc.getPage(n);
    try {
      const content = await page.getTextContent();
      out.push({ page: n, text: assemblePageText(content.items as never) });
    } finally {
      page.cleanup();
    }
  }
  onProgress?.(pages.length, pages.length, pages[pages.length - 1] ?? 0);
  return out;
}

export interface PageImage {
  page: number;
  blob: Blob;
}

/** Renders one page to an image blob on a canvas. */
export async function renderPage(doc: Pdfjs.PDFDocumentProxy, n: number, format: ImageFormat, scale: number, signal?: AbortSignal): Promise<Blob> {
  const page = await doc.getPage(n);
  let canvas: HTMLCanvasElement | null = null;
  try {
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: renderScale(base.width, base.height, scale) });
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const task = page.render({ canvas, viewport });
    const onAbort = () => task.cancel();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      await task.promise;
    } catch (e) {
      if (signal?.aborted) throw new ToolAbortedError();
      throw e;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas!.toBlob(resolve, imageMime(format), format === 'jpeg' ? JPEG_QUALITY : undefined));
    if (!blob) throw new ToolError('Could not read this PDF.', 'pdf_canvas');
    return blob;
  } finally {
    if (canvas) {
      canvas.width = 0; // release the pixel memory now
      canvas.height = 0;
    }
    page.cleanup();
  }
}

export interface RedactedPage {
  /** 0-based page of the original. */
  index: number;
  jpeg: Uint8Array<ArrayBuffer>;
  /** The page as shown (crop box, rotation applied), in points. */
  widthPt: number;
  heightPt: number;
}

/** A black box in fractions (0 to 1) of the shown page, measured from the top left. */
export interface BlackBox { x: number; y: number; w: number; h: number }

/** Renders a page with black boxes burned into the pixels, so what lies under them cannot be recovered from the result. */
export async function renderRedacted(doc: Pdfjs.PDFDocumentProxy, n: number, boxes: readonly BlackBox[], scale: number, signal?: AbortSignal): Promise<RedactedPage> {
  const page = await doc.getPage(n);
  let canvas: HTMLCanvasElement | null = null;
  try {
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: renderScale(base.width, base.height, scale) });
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const task = page.render({ canvas, viewport });
    const onAbort = () => task.cancel();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      await task.promise;
    } catch (e) {
      if (signal?.aborted) throw new ToolAbortedError();
      throw e;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ToolError('Could not read this PDF.', 'pdf_canvas');
    ctx.fillStyle = '#000';
    for (const b of boxes) {
      // round outwards so no edge pixel of what is covered is left
      const x0 = Math.floor(b.x * canvas.width);
      const y0 = Math.floor(b.y * canvas.height);
      const x1 = Math.ceil((b.x + b.w) * canvas.width);
      const y1 = Math.ceil((b.y + b.h) * canvas.height);
      ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas!.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) throw new ToolError('Could not read this PDF.', 'pdf_canvas');
    return { index: n - 1, jpeg: new Uint8Array(await blob.arrayBuffer()), widthPt: base.width, heightPt: base.height };
  } finally {
    if (canvas) { canvas.width = 0; canvas.height = 0; }
    page.cleanup();
  }
}

export async function renderPages(doc: Pdfjs.PDFDocumentProxy, pages: readonly number[], format: ImageFormat, scale: number, onProgress?: Progress, signal?: AbortSignal, onImage?: (img: PageImage) => void): Promise<PageImage[]> {
  const out: PageImage[] = [];
  for (const [i, n] of pages.entries()) {
    check(signal);
    onProgress?.(i, pages.length, n);
    try {
      const img = { page: n, blob: await renderPage(doc, n, format, scale, signal) };
      out.push(img);
      onImage?.(img);
    } catch (e) {
      if (e instanceof ToolAbortedError || e instanceof ToolError) throw e;
      throw readerError(e);
    }
  }
  onProgress?.(pages.length, pages.length, pages[pages.length - 1] ?? 0);
  return out;
}
