import { EncryptedPDFError, PDFDocument, degrees } from 'pdf-lib';
import { ToolError } from '../../../core/tool-runner/tool-runner';
import { indicesOf } from '../domain/page-ranges';
import { PdfJob, PdfOutput } from '../domain/pdf-job';

async function open(blob: Blob): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(await blob.arrayBuffer());
  } catch (e) {
    // pdf-lib's error class does not survive its ES5 build, so instanceof alone misses it.
    if (e instanceof EncryptedPDFError || (e instanceof Error && /is encrypted/i.test(e.message))) {
      throw new ToolError('This PDF is password-protected. Remove the password and try again.', 'pdf_encrypted');
    }
    throw new ToolError('This file is not a valid PDF, or it is damaged.', 'pdf_invalid');
  }
}

async function save(doc: PDFDocument): Promise<PdfOutput['files'][number]> {
  const saved = await doc.save();
  const bytes = new Uint8Array(saved.length);
  bytes.set(saved);
  return { bytes, pages: doc.getPageCount() };
}

export async function runPdf(job: PdfJob, progress: (f: number) => void = () => undefined): Promise<PdfOutput> {
  switch (job.op) {
    case 'inspect': {
      const doc = await open(job.file);
      return { files: [{ bytes: new Uint8Array(0), pages: doc.getPageCount() }] };
    }
    case 'merge': {
      if (job.files.length < 2) throw new ToolError('Add at least two PDFs to merge.', 'pdf_input');
      const out = await PDFDocument.create();
      for (let i = 0; i < job.files.length; i++) {
        const src = await open(job.files[i]);
        const pages = await out.copyPages(src, src.getPageIndices());
        pages.forEach((p) => out.addPage(p));
        progress((i + 1) / job.files.length);
      }
      return { files: [await save(out)] };
    }
    case 'organize': {
      const src = await open(job.file);
      let idx = job.ranges ? job.ranges.flatMap(indicesOf) : src.getPageIndices();
      if (job.reverse) idx = [...idx].reverse();
      const out = await PDFDocument.create();
      const pages = await out.copyPages(src, idx);
      pages.forEach((p) => {
        if (job.rotate) p.setRotation(degrees((((p.getRotation().angle + job.rotate) % 360) + 360) % 360));
        out.addPage(p);
      });
      return { files: [await save(out)] };
    }
    case 'split': {
      const src = await open(job.file);
      const groups = job.mode === 'single' ? [job.ranges.flatMap(indicesOf)] : job.ranges.map(indicesOf);
      const files: PdfOutput['files'] = [];
      for (const idx of groups) {
        const out = await PDFDocument.create();
        (await out.copyPages(src, idx)).forEach((p) => out.addPage(p));
        files.push(await save(out));
        progress(files.length / groups.length);
      }
      return { files };
    }
  }
}
