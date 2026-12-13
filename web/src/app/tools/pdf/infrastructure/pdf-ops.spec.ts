import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { runPdf } from './pdf-ops';

async function sample(pages: number): Promise<Blob> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([100 + i, 200]); // widths identify the pages
  return new Blob([(await doc.save()) as BlobPart]);
}

async function widths(bytes: Uint8Array): Promise<number[]> {
  return (await PDFDocument.load(bytes)).getPages().map((p) => p.getWidth());
}

describe('organize', () => {
  it('reorders and drops pages', async () => {
    const out = await runPdf({ op: 'organize', file: await sample(5), ranges: [{ from: 3, to: 3 }, { from: 1, to: 2 }], rotate: 0, reverse: false });
    expect(await widths(out.files[0].bytes)).toEqual([102, 100, 101]);
  });
  it('reverses all pages', async () => {
    const out = await runPdf({ op: 'organize', file: await sample(3), ranges: null, rotate: 0, reverse: true });
    expect(await widths(out.files[0].bytes)).toEqual([102, 101, 100]);
  });
  it('rotates pages', async () => {
    const out = await runPdf({ op: 'organize', file: await sample(2), ranges: null, rotate: 270, reverse: false });
    const doc = await PDFDocument.load(out.files[0].bytes);
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([270, 270]);
  });
  it('adds to an existing rotation, repeats pages, and combines options', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([100, 200]).setRotation(degrees(90));
    doc.addPage([101, 200]);
    const file = new Blob([(await doc.save()) as BlobPart]);
    const out = await runPdf({ op: 'organize', file, ranges: [{ from: 1, to: 1 }, { from: 1, to: 2 }], rotate: 270, reverse: true });
    const res = await PDFDocument.load(out.files[0].bytes);
    expect(res.getPages().map((p) => p.getWidth())).toEqual([101, 100, 100]);
    expect(res.getPages().map((p) => p.getRotation().angle)).toEqual([270, 0, 0]);
  });
});
