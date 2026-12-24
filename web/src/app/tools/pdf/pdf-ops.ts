import { EncryptedPDFError, PDFDocument, PDFName, degrees } from 'pdf-lib';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { loadFont } from '../../shared/pdf/load-font';
import { fontFile } from '../../shared/pdf/pdf-fonts';
import { indicesOf } from './page-ranges';
import { PdfJob, PdfOutput } from './pdf-job';
import { Recode, compressImages } from './pdf-compress';
import { MAX_FORM_BYTES } from './pdf-form-model';
import { fillForm, readForm } from './pdf-form';
import { drawBox, rectFor, shownAspectOf, turnOf } from './sign-geometry';

async function open(blob: Blob): Promise<PDFDocument> {
  try {
    const doc = await PDFDocument.load(await blob.arrayBuffer());
    doc.getPageCount(); // a damaged page tree only fails here, so check it inside this try
    return doc;
  } catch (e) {
    // pdf-lib's error class does not survive its ES5 build, so instanceof alone misses it.
    if (e instanceof EncryptedPDFError || (e instanceof Error && /is encrypted/i.test(e.message))) {
      throw new ToolError('This PDF is password-protected. Remove the password and try again.', 'pdf_encrypted');
    }
    throw new ToolError('This file is not a valid PDF, or it is damaged.', 'pdf_invalid');
  }
}

async function save(doc: PDFDocument, options?: { updateFieldAppearances: boolean }): Promise<PdfOutput['files'][number]> {
  const saved = await doc.save(options);
  const bytes = new Uint8Array(saved.length);
  bytes.set(saved);
  return { bytes, pages: doc.getPageCount() };
}

export async function runPdf(job: PdfJob, progress: (f: number) => void = () => undefined, recode?: Recode, load: (url: string) => Promise<Uint8Array> = loadFont): Promise<PdfOutput> {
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
    case 'arrange': {
      if (job.pages.length === 0) throw new ToolError('Keep at least one page.', 'pdf_input');
      const src = await open(job.file);
      const count = src.getPageCount();
      if (job.pages.some((p) => !Number.isInteger(p.index) || p.index < 0 || p.index >= count)) throw new ToolError('The page list does not match this PDF.', 'pdf_input');
      const out = await PDFDocument.create();
      const copies = await out.copyPages(src, job.pages.map((p) => p.index));
      copies.forEach((page, i) => {
        const extra = job.pages[i].rotate;
        if (extra) {
          const base = Math.round(page.getRotation().angle / 90) * 90; // a file may carry an odd angle; pdf-lib only accepts quarter turns
          page.setRotation(degrees((((base + extra) % 360) + 360) % 360));
        }
        out.addPage(page);
      });
      return { files: [await save(out)] };
    }
    case 'redact': {
      if (job.pages.length === 0) throw new ToolError('Draw a black box on a page first.', 'pdf_input');
      const src = await open(job.file);
      const count = src.getPageCount();
      const byIndex = new Map(job.pages.map((p) => [p.index, p]));
      if (byIndex.size !== job.pages.length || job.pages.some((p) => !Number.isInteger(p.index) || p.index < 0 || p.index >= count || !(p.widthPt > 0) || !(p.heightPt > 0))) {
        throw new ToolError('The page list does not match this PDF.', 'pdf_input');
      }
      // A fresh document: redacted pages are only a picture, the others are copied, and nothing else of the original (hidden text, old versions, properties) comes along.
      // A link, destination or article thread on a kept page may point at a redacted page, and copying that reference would bring the
      // whole original page (and its text) along. So annotations and the other cross-page entries are removed from the source first.
      for (const page of src.getPages()) {
        for (const key of ['Annots', 'B', 'Thread', 'StructParents', 'PieceInfo', 'Metadata', 'AA']) page.node.delete(PDFName.of(key));
      }
      const out = await PDFDocument.create();
      for (let i = 0; i < count; i++) {
        const r = byIndex.get(i);
        if (r) {
          let img;
          try { img = await out.embedJpg(r.jpeg); } catch { throw new ToolError('Could not read this PDF.', 'pdf_canvas'); }
          const page = out.addPage([r.widthPt, r.heightPt]);
          page.drawImage(img, { x: 0, y: 0, width: r.widthPt, height: r.heightPt });
        } else {
          const [copy] = await out.copyPages(src, [i]);
          out.addPage(copy);
        }
        progress((i + 1) / count);
      }
      out.setTitle('');
      out.setProducer('Morph');
      return { files: [await save(out)] };
    }
    case 'sign': {
      if (job.placements.length === 0) throw new ToolError('Place the signature on a page first.', 'pdf_input');
      const doc = await open(job.file);
      const count = doc.getPageCount();
      if (job.placements.some((p) => !Number.isInteger(p.page) || p.page < 0 || p.page >= count || ![p.x, p.y, p.w].every(Number.isFinite))) throw new ToolError('The page list does not match this PDF.', 'pdf_input');
      let image;
      try {
        image = await doc.embedPng(job.png);
      } catch {
        throw new ToolError('The signature picture could not be read.', 'pdf_input');
      }
      for (const [i, p] of job.placements.entries()) {
        const page = doc.getPage(p.page);
        // The viewer shows the crop box (the media box when there is none), turned by the page's rotation.
        // pdf.js shows the crop box cut to the media box, with its corners in either order.
        const media = page.getMediaBox();
        const crop = page.getCropBox();
        const left = Math.max(Math.min(crop.x, crop.x + crop.width), media.x);
        const bottom = Math.max(Math.min(crop.y, crop.y + crop.height), media.y);
        const right = Math.min(Math.max(crop.x, crop.x + crop.width), media.x + media.width);
        const top = Math.min(Math.max(crop.y, crop.y + crop.height), media.y + media.height);
        const w = right - left;
        const h = top - bottom;
        const turn = turnOf(page.getRotation().angle);
        // The height comes from the picture's own shape, so it is never stretched.
        const rect = rectFor(p, image.width / image.height, shownAspectOf(w > 0 ? w : crop.width, h > 0 ? h : crop.height, turn));
        const b = drawBox(rect, w > 0 ? w : crop.width, h > 0 ? h : crop.height, turn);
        page.drawImage(image, { x: (w > 0 ? left : crop.x) + b.x, y: (h > 0 ? bottom : crop.y) + b.y, width: b.width, height: b.height, rotate: degrees(b.rotate) });
        progress((i + 1) / job.placements.length);
      }
      return { files: [await save(doc)] };
    }
    case 'compress': {
      if (!recode) throw new ToolError('This browser cannot shrink pictures in a PDF. Try a current Chrome, Edge or Firefox.', 'pdf_unsupported');
      const src = await open(job.file);
      progress(0.02);
      const stats = await compressImages(src, job.level, recode, (f) => progress(0.02 + f * 0.9));
      const file = stats.recoded > 0 ? await save(src) : null;
      progress(1);
      // Nothing smaller came out (no large photos, or no gain): hand back the original file untouched, never a bigger one.
      if (!file || file.bytes.byteLength >= job.file.size) {
        const bytes = new Uint8Array(await job.file.arrayBuffer());
        return { files: [{ bytes, pages: src.getPageCount() }], compress: { images: stats.images, recoded: 0, inputBytes: job.file.size } };
      }
      return { files: [file], compress: { ...stats, inputBytes: job.file.size } };
    }
    case 'form-read': {
      if (job.file.size > MAX_FORM_BYTES) throw new ToolError('This PDF is too large to fill (limit 100 MB).', 'pdf_too_big');
      const doc = await open(job.file);
      return { files: [{ bytes: new Uint8Array(0), pages: doc.getPageCount() }], form: readForm(doc) };
    }
    case 'form-fill': {
      if (job.file.size > MAX_FORM_BYTES) throw new ToolError('This PDF is too large to fill (limit 100 MB).', 'pdf_too_big');
      const doc = await open(job.file);
      progress(0.3);
      await fillForm(doc, new Map(job.values), job.flatten, () => load(job.fontsUrl + fontFile('sans', 'regular')));
      progress(0.7);
      doc.setProducer('Morph');
      return { files: [await save(doc, { updateFieldAppearances: false })] };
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
