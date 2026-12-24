import { DOCUMENT, Injectable, inject } from '@angular/core';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { fontsUrl } from '../../shared/pdf/pdf-fonts';
import { PageRange } from './page-ranges';
import { MAX_PAGES_PER_RUN } from './pdf-text';
import { FormInfo, FormValue } from './pdf-form-model';
import { PdfOutput, Rotation } from './pdf-job';
import { CompressLevel } from './pdf-compress';
import { Placement } from './sign-geometry';
import { PDF_RUNNER } from './pdf-runner';
import { BlackBox, PageImage, Progress, RedactedPage, extractText, openPdf, renderPage, renderPages, renderRedacted } from './pdf-reader';
import { ImageFormat, PageText, selectPages } from './pdf-text';
import { loadPdfjs } from './pdfjs-loader';
import { OcrPage, createOcrEngine } from '../../core/ocr/ocr';

/** Preview size: a 612 pt wide page comes out about 200 px wide. */
const THUMB_SCALE = 0.33;

export interface ReadOptions {
  signal?: AbortSignal;
  onProgress?: Progress;
}

export interface TextResult {
  pages: PageText[];
  truncated: boolean;
  /** OCR with `searchable`: the pages as one PDF with a text layer. */
  searchable?: Uint8Array<ArrayBuffer>;
}

export interface ImagesResult {
  images: PageImage[];
  truncated: boolean;
}

/** Pages are drawn at three times their size in points (about 216 dpi) for text recognition. */
const OCR_SCALE = 3;

/** Redacted pages are drawn at twice their size in points (about 144 dpi), enough to read the text that is left. */
const REDACT_SCALE = 2;

@Injectable()
export class PdfToolService {
  private readonly runner = inject(PDF_RUNNER);
  private readonly stats = inject(StatsService);
  private readonly document = inject(DOCUMENT);
  /** The OCR engine maker; a field so a test can replace it. */
  engineFactory: typeof createOcrEngine = createOcrEngine;

  /** Page count of a PDF. Not reported as usage. */
  async pageCount(file: Blob, options?: RunOptions): Promise<number> {
    const out = await this.runner.run({ op: 'inspect', file }, options);
    return out.files[0].pages;
  }

  async merge(files: Blob[], options?: RunOptions): Promise<PdfOutput> {
    const size = files.reduce((n, f) => n + f.size, 0);
    return this.report('merge', size, () => this.runner.run({ op: 'merge', files }, options));
  }

  async split(file: Blob, ranges: PageRange[], mode: 'separate' | 'single', options?: RunOptions): Promise<PdfOutput> {
    return this.report('split', file.size, () => this.runner.run({ op: 'split', file, ranges, mode }, options));
  }

  async organize(file: Blob, ranges: PageRange[] | null, rotate: Rotation, reverse: boolean, options?: RunOptions): Promise<PdfOutput> {
    return this.report('organize', file.size, () => this.runner.run({ op: 'organize', file, ranges, rotate, reverse }, options));
  }

  /** Saves the kept pages in the chosen order with their extra rotation. */
  async arrange(file: Blob, pages: { index: number; rotate: Rotation }[], options?: RunOptions): Promise<PdfOutput> {
    return this.report('arrange', file.size, () => this.runner.run({ op: 'arrange', file, pages }, options));
  }

  /** Makes the pictures in a PDF smaller. Text and vector drawings are kept as they are. */
  async compress(file: Blob, level: CompressLevel, options?: RunOptions): Promise<PdfOutput> {
    return this.report('compress', file.size, () => this.runner.run({ op: 'compress', file, level }, options));
  }

  /** Puts the signature picture (a PNG with transparency) on the placed spots. */
  async sign(file: Blob, png: Uint8Array<ArrayBuffer>, placements: Placement[], options?: RunOptions): Promise<PdfOutput> {
    return this.report('sign', file.size, () => this.runner.run({ op: 'sign', file, png, placements }, options));
  }

  /** Burns the black boxes into the chosen pages (as pictures) and copies the other pages as they are. */
  async redact(file: Blob, boxes: ReadonlyMap<number, BlackBox[]>, options?: RunOptions): Promise<PdfOutput> {
    return this.report('redact', file.size, async () => {
      const pages: RedactedPage[] = [];
      await this.withDocument(file, async (doc) => {
        for (const [index, list] of [...boxes].sort((a, b) => a[0] - b[0])) {
          pages.push(await renderRedacted(doc, index + 1, list, REDACT_SCALE, options?.signal));
        }
      }, options?.signal);
      return this.runner.run({ op: 'redact', file, pages }, options);
    });
  }

  /** The fields of the PDF's form. Not reported as usage. */
  async readForm(file: Blob, options?: RunOptions): Promise<FormInfo> {
    const out = await this.runner.run({ op: 'form-read', file }, options);
    return out.form!;
  }

  /** Writes the changed field values (by field position) and saves a new PDF; `flatten` makes the form plain page content. */
  async fillForm(file: Blob, values: ReadonlyMap<number, FormValue>, flatten: boolean, options?: RunOptions): Promise<PdfOutput> {
    return this.report('fill', file.size, () => this.runner.run({ op: 'form-fill', file, values: [...values], flatten, fontsUrl: fontsUrl(this.document.baseURI) }, options));
  }

  /** One page drawn about `widthPx` wide, with its shown size in points. Not reported as usage. */
  async pagePreview(file: Blob, pageNumber: number, widthPx: number, signal?: AbortSignal): Promise<{ blob: Blob; widthPt: number; heightPt: number }> {
    return this.withDocument(file, async (doc) => {
      const page = await doc.getPage(pageNumber);
      const vp = page.getViewport({ scale: 1 });
      page.cleanup();
      const blob = await renderPage(doc, pageNumber, 'jpeg', widthPx / vp.width, signal);
      return { blob, widthPt: vp.width, heightPt: vp.height };
    }, signal);
  }

  /** Small previews of the first pages, for the Arrange view. `onThumb` fires as each one is done. Not reported as usage. */
  async thumbnails(file: Blob, onThumb: (page: number, blob: Blob) => void, signal?: AbortSignal): Promise<void> {
    await this.withDocument(file, async (doc) => {
      const last = Math.min(doc.numPages, MAX_PAGES_PER_RUN);
      for (let n = 1; n <= last; n++) {
        if (signal?.aborted) throw new ToolAbortedError();
        try {
          onThumb(n, await renderPage(doc, n, 'jpeg', THUMB_SCALE, signal));
        } catch (e) {
          if (e instanceof ToolAbortedError || signal?.aborted) throw e; // one page that cannot be drawn leaves a blank card, the rest still show
        }
      }
    }, signal);
  }

  /** Text of the chosen pages (null ranges = all). Runs pdf.js in its own worker; the file never leaves the device. */
  async text(file: Blob, ranges: PageRange[] | null, options: ReadOptions = {}): Promise<TextResult> {
    return this.report('text', file.size, () =>
      this.withDocument(file, async (doc) => {
        const sel = selectPages(ranges, doc.numPages);
        return { pages: await extractText(doc, sel.pages, options.onProgress, options.signal), truncated: sel.truncated };
      }, options.signal), 'txt');
  }

  /**
   * Reads the text of the chosen pages from their pictures (OCR), for scanned PDFs. Each page is drawn, then recognised by the
   * engine in its own worker; the file never leaves the device and only the language data is downloaded (from our own server).
   */
  async ocr(file: Blob, ranges: PageRange[] | null, language: string, options: ReadOptions & { searchable?: boolean } = {}): Promise<TextResult> {
    return this.report('ocr', file.size, async () => {
      const engine = await this.engineFactory(language, options.signal);
      // Cancel stops the engine at once, so a slow page cannot keep running.
      const stop = () => void engine.terminate();
      options.signal?.addEventListener('abort', stop, { once: true });
      try {
        return await this.withDocument(file, async (doc) => {
          const sel = selectPages(ranges, doc.numPages);
          const pages: PageText[] = [];
          const pdfs: Uint8Array<ArrayBuffer>[] = [];
          for (const [i, n] of sel.pages.entries()) {
            if (options.signal?.aborted) throw new ToolAbortedError();
            options.onProgress?.(i, sel.pages.length, n);
            // A searchable PDF keeps the picture, so it is a JPEG (small); plain text reading keeps the sharper PNG.
            const image = await renderPage(doc, n, options.searchable ? 'jpeg' : 'png', OCR_SCALE, options.signal);
            let read: OcrPage;
            try {
              read = await engine.recognize(image, options.signal, options.searchable);
            } catch (e) {
              if (options.signal?.aborted) throw new ToolAbortedError();
              throw e;
            }
            pages.push({ page: n, text: read.text.trim() });
            if (read.pdf) pdfs.push(read.pdf);
          }
          options.onProgress?.(sel.pages.length, sel.pages.length, sel.pages[sel.pages.length - 1] ?? 0);
          const searchable = pdfs.length ? await this.joinPages(pdfs, options.signal) : undefined;
          return { pages, truncated: sel.truncated, searchable };
        }, options.signal);
      } finally {
        options.signal?.removeEventListener('abort', stop);
        await engine.terminate();
      }
    }, 'txt');
  }

  /** The one-page PDFs of the OCR engine as one file. */
  private async joinPages(pdfs: Uint8Array<ArrayBuffer>[], signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
    if (pdfs.length === 1) return pdfs[0];
    const out = await this.runner.run({ op: 'merge', files: pdfs.map((b) => new Blob([b], { type: 'application/pdf' })) }, { signal });
    return out.files[0].bytes;
  }

  /** Each chosen page as an image. `onImage` fires as soon as a page is done. */
  async images(file: Blob, ranges: PageRange[] | null, format: ImageFormat, scale: number, options: ReadOptions & { onImage?: (img: PageImage) => void } = {}): Promise<ImagesResult> {
    return this.report('images', file.size, () =>
      this.withDocument(file, async (doc) => {
        const sel = selectPages(ranges, doc.numPages);
        return { images: await renderPages(doc, sel.pages, format, scale, options.onProgress, options.signal, options.onImage), truncated: sel.truncated };
      }, options.signal), format === 'png' ? 'png' : 'jpg');
  }

  private async withDocument<T>(file: Blob, work: (doc: import('pdfjs-dist').PDFDocumentProxy) => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) throw new ToolAbortedError();
    const handle = await loadPdfjs();
    // Cancel stops the pdf.js worker at once, so a heavy page cannot keep running.
    const stop = () => handle.dispose();
    signal?.addEventListener('abort', stop, { once: true });
    try {
      if (signal?.aborted) throw new ToolAbortedError();
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (signal?.aborted) throw new ToolAbortedError();
      const open = await openPdf(handle.pdfjs, bytes);
      try {
        return await work(open.doc);
      } finally {
        // After a cancel the pdf.js worker is already stopped and would never answer, so do not wait for it.
        if (signal?.aborted) void open.close().catch(() => undefined);
        else await open.close().catch(() => undefined);
      }
    } catch (e) {
      if (signal?.aborted) throw new ToolAbortedError();
      throw e;
    } finally {
      signal?.removeEventListener('abort', stop);
      handle.dispose();
    }
  }

  /** Only tool, converter, extensions and total byte size are reported. */
  private async report<T>(converter: 'merge' | 'split' | 'organize' | 'arrange' | 'compress' | 'sign' | 'redact' | 'fill' | 'text' | 'ocr' | 'images', sizeBytes: number, run: () => Promise<T>, outputExt = 'pdf'): Promise<T> {
    const base = { tool: 'pdf', converter, inputExt: 'pdf', outputExt, sizeBytes };
    try {
      const out = await run();
      void this.stats.record(base);
      return out;
    } catch (error) {
      if (!(error instanceof ToolAbortedError)) void this.stats.record({ ...base, error });
      throw error;
    }
  }
}
