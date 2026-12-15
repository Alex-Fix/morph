import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { PdfjsModule, extractText, openPdf, readerError } from './pdf-reader';
import { formatDocumentText, hasAnyText } from './pdf-text';

async function pdfjs(): Promise<PdfjsModule> {
  // The legacy build runs in Node; pdf.js falls back to a same-thread "fake worker" there.
  return (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfjsModule;
}

async function samplePdf(pages: (string[] | null)[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([300, 300]);
    lines?.forEach((l, i) => page.drawText(l, { x: 20, y: 260 - i * 30, size: 14, font }));
  }
  return doc.save();
}

describe('extractText with pdf.js', () => {
  it('reads text per page, with line breaks, and keeps blank pages', async () => {
    const lib = await pdfjs();
    const open = await openPdf(lib, await samplePdf([['Hello world', 'Second line'], null, ['Page three']]));
    try {
      expect(open.doc.numPages).toBe(3);
      const pages = await extractText(open.doc, [1, 2, 3]);
      expect(pages[0].text).toBe('Hello world\nSecond line');
      expect(pages[1].text).toBe('');
      expect(pages[2].text).toBe('Page three');
      expect(hasAnyText(pages)).toBe(true);
      expect(formatDocumentText(pages)).toContain('--- Page 3 ---\nPage three');
    } finally {
      await open.close();
    }
  });

  it('reads only the chosen pages and reports progress', async () => {
    const lib = await pdfjs();
    const open = await openPdf(lib, await samplePdf([['one'], ['two'], ['three']]));
    try {
      const seen: number[] = [];
      const pages = await extractText(open.doc, [3, 1], (_d, _t, p) => seen.push(p));
      expect(pages.map((p) => p.text)).toEqual(['three', 'one']);
      expect(seen[0]).toBe(3);
    } finally {
      await open.close();
    }
  });

  it('finds no text in a PDF without a text layer', async () => {
    const lib = await pdfjs();
    const open = await openPdf(lib, await samplePdf([null]));
    try {
      expect(hasAnyText(await extractText(open.doc, [1]))).toBe(false);
    } finally {
      await open.close();
    }
  });

  it('stops when cancelled', async () => {
    const lib = await pdfjs();
    const open = await openPdf(lib, await samplePdf([['a'], ['b']]));
    try {
      const ctrl = new AbortController();
      ctrl.abort();
      await expect(extractText(open.doc, [1, 2], undefined, ctrl.signal)).rejects.toThrow('Cancelled');
    } finally {
      await open.close();
    }
  });
});

describe('openPdf errors', () => {
  it('says a damaged file is not a valid PDF', async () => {
    const lib = await pdfjs();
    const err = await openPdf(lib, new TextEncoder().encode('this is not a pdf')).catch((e) => e);
    expect(err).toBeInstanceOf(ToolError);
    expect(err.message).toBe('This file is not a valid PDF, or it is damaged.');
  });
});

describe('readerError', () => {
  it('maps pdf.js exceptions to messages without file details', () => {
    expect(readerError({ name: 'PasswordException', message: 'secret.pdf' }).message).toBe('This PDF is password-protected. Remove the password and try again.');
    expect(readerError({ name: 'InvalidPDFException' }).message).toBe('This file is not a valid PDF, or it is damaged.');
    expect(readerError(new Error('boom')).message).toBe('Could not read this PDF.');
  });
});
