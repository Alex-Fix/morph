import { PDFDocument, PDFName, degrees } from 'pdf-lib';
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

describe('arrange', () => {
  it('keeps the given pages in the given order with extra rotation', async () => {
    const out = await runPdf({ op: 'arrange', file: await sample(4), pages: [{ index: 3, rotate: 90 }, { index: 0, rotate: 0 }, { index: 3, rotate: 270 }] });
    const doc = await PDFDocument.load(out.files[0].bytes);
    expect(doc.getPages().map((p) => p.getWidth())).toEqual([103, 100, 103]);
    expect(doc.getPages().map((p) => p.getRotation().angle)).toEqual([90, 0, 270]);
  });
  it('adds to the rotation a page already has', async () => {
    const d = await PDFDocument.create();
    d.addPage([100, 200]).setRotation(degrees(90));
    const out = await runPdf({ op: 'arrange', file: new Blob([(await d.save()) as BlobPart]), pages: [{ index: 0, rotate: 270 }] });
    expect((await PDFDocument.load(out.files[0].bytes)).getPage(0).getRotation().angle).toBe(0);
  });
  it('refuses an empty list and page numbers that do not exist', async () => {
    await expect(runPdf({ op: 'arrange', file: await sample(2), pages: [] })).rejects.toThrow();
    await expect(runPdf({ op: 'arrange', file: await sample(2), pages: [{ index: 2, rotate: 0 }] })).rejects.toThrow();
    await expect(runPdf({ op: 'arrange', file: await sample(2), pages: [{ index: -1, rotate: 0 }] })).rejects.toThrow();
  });
});

describe('sign', () => {
  const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
  it('draws the picture on the chosen pages and keeps everything else', async () => {
    const out = await runPdf({ op: 'sign', file: await sample(3), png: PNG, placements: [{ page: 2, x: 0.1, y: 0.1, w: 0.2 }, { page: 0, x: 0.5, y: 0.5, w: 0.2 }] });
    const doc = await PDFDocument.load(out.files[0].bytes);
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getPages().map((p) => p.getWidth())).toEqual([100, 101, 102]);
    // pages 0 and 2 now carry an image, page 1 does not
    const xobj = (i: number) => doc.getPage(i).node.Resources()?.lookup(PDFName.of('XObject')) !== undefined;
    expect([xobj(0), xobj(1), xobj(2)]).toEqual([true, false, true]);
  });
  it('refuses nothing to place, bad pages and a broken picture', async () => {
    await expect(runPdf({ op: 'sign', file: await sample(1), png: PNG, placements: [] })).rejects.toThrow();
    await expect(runPdf({ op: 'sign', file: await sample(1), png: PNG, placements: [{ page: 3, x: 0, y: 0, w: 0.1 }] })).rejects.toThrow();
    await expect(runPdf({ op: 'sign', file: await sample(1), png: new Uint8Array([1, 2, 3]), placements: [{ page: 0, x: 0, y: 0, w: 0.1 }] })).rejects.toThrow(/picture/);
  });
});
