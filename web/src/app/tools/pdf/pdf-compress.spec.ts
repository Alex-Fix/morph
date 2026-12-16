import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { LEVELS, MIN_IMAGE_BYTES, Recode, compressImages } from './pdf-compress';
import { runPdf } from './pdf-ops';

/** A document with one "JPEG" picture (any bytes: the logic never decodes it, the fake recoder does). */
async function withImage(extra: Record<string, unknown> = {}, size = MIN_IMAGE_BYTES * 2): Promise<{ doc: PDFDocument; ref: PDFRef }> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  const dict = doc.context.obj({ Type: 'XObject', Subtype: 'Image', Width: 3000, Height: 2000, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode', ...extra });
  const ref = doc.context.register(PDFRawStream.of(dict as PDFDict, new Uint8Array(size).fill(7)));
  return { doc, ref };
}

const halve: Recode = async (jpeg, o) => ({ bytes: new Uint8Array(Math.floor(jpeg.length / 2)), width: Math.min(o.width, o.maxSide), height: Math.round((o.height * Math.min(o.width, o.maxSide)) / o.width) });

describe('compressImages', () => {
  it('replaces a big RGB JPEG with the smaller one and updates its size fields', async () => {
    const { doc, ref } = await withImage();
    const stats = await compressImages(doc, 'balanced', halve);
    expect(stats).toEqual({ images: 1, recoded: 1 });
    const s = doc.context.lookup(ref) as PDFRawStream;
    expect(s.getContentsSize()).toBe(MIN_IMAGE_BYTES);
    expect((s.dict.get(PDFName.of('Width')) as PDFNumber).asNumber()).toBe(LEVELS.balanced.maxSide);
    expect((s.dict.get(PDFName.of('Height')) as PDFNumber).asNumber()).toBe(1067);
  });
  it('keeps the soft mask reference', async () => {
    const { doc, ref } = await withImage();
    const mask = doc.context.register(PDFRawStream.of(doc.context.obj({ Subtype: 'Image', Width: 3000, Height: 2000, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }) as PDFDict, new Uint8Array(10)));
    (doc.context.lookup(ref) as PDFRawStream).dict.set(PDFName.of('SMask'), mask);
    await compressImages(doc, 'light', halve);
    expect((doc.context.lookup(ref) as PDFRawStream).dict.get(PDFName.of('SMask'))).toBe(mask);
  });
  it('leaves small pictures, other filters, masks and unusual colors alone', async () => {
    for (const [extra, size] of [[{}, MIN_IMAGE_BYTES - 1], [{ Filter: 'FlateDecode' }, undefined], [{ ImageMask: true }, undefined], [{ Decode: [1, 0, 1, 0, 1, 0] }, undefined], [{ ColorSpace: 'DeviceCMYK' }, undefined], [{ ColorSpace: 'DeviceGray' }, undefined], [{ BitsPerComponent: 1 }, undefined]] as const) {
      const { doc, ref } = await withImage(extra, size);
      const before = (doc.context.lookup(ref) as PDFRawStream).getContentsSize();
      const stats = await compressImages(doc, 'strong', halve);
      expect(stats.recoded, JSON.stringify(extra)).toBe(0);
      expect((doc.context.lookup(ref) as PDFRawStream).getContentsSize()).toBe(before);
    }
  });
  it('keeps the original when the new picture is not clearly smaller or cannot be made', async () => {
    const { doc, ref } = await withImage();
    const same: Recode = async (j) => ({ bytes: new Uint8Array(j.length), width: 10, height: 10 });
    expect((await compressImages(doc, 'light', same)).recoded).toBe(0);
    expect((await compressImages(doc, 'light', async () => null)).recoded).toBe(0);
    expect((await compressImages(doc, 'light', async () => { throw new Error('bad jpeg'); })).recoded).toBe(0);
    expect((doc.context.lookup(ref) as PDFRawStream).getContentsSize()).toBe(MIN_IMAGE_BYTES * 2);
  });
  it('leaves a picture alone that is the soft mask of another, and one whose mask has a matte', async () => {
    const { doc, ref } = await withImage();
    const other = await withImage();
    // `ref` becomes the soft mask of a second picture in the same document.
    const second = doc.context.register(PDFRawStream.of(doc.context.obj({ Subtype: 'Image', Width: 3000, Height: 2000, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode', SMask: ref }) as PDFDict, new Uint8Array(1000)));
    expect((await compressImages(doc, 'light', halve)).recoded).toBe(0);
    expect((doc.context.lookup(ref) as PDFRawStream).getContentsSize()).toBe(MIN_IMAGE_BYTES * 2);
    expect(second).toBeTruthy();
    // a picture whose soft mask has /Matte
    const mask = other.doc.context.register(PDFRawStream.of(other.doc.context.obj({ Subtype: 'Image', Width: 3000, Height: 2000, ColorSpace: 'DeviceGray', BitsPerComponent: 8, Matte: [0, 0, 0] }) as PDFDict, new Uint8Array(10)));
    (other.doc.context.lookup(other.ref) as PDFRawStream).dict.set(PDFName.of('SMask'), mask);
    expect((await compressImages(other.doc, 'light', halve)).recoded).toBe(0);
  });
  it('keeps the other entries of the picture, such as optional content and structure', async () => {
    const { doc, ref } = await withImage({ StructParent: 4, Intent: 'Perceptual', DecodeParms: null });
    await compressImages(doc, 'light', halve);
    const d = (doc.context.lookup(ref) as PDFRawStream).dict;
    expect((d.get(PDFName.of('StructParent')) as PDFNumber).asNumber()).toBe(4);
    expect(d.has(PDFName.of('Intent'))).toBe(true);
    expect(d.has(PDFName.of('DecodeParms'))).toBe(false);
  });
  it('skips pictures with too many pixels', async () => {
    const { doc } = await withImage({ Width: 9000, Height: 9000 });
    expect((await compressImages(doc, 'light', halve)).recoded).toBe(0);
  });
  it('accepts an ICC color space with 3 components', async () => {
    const { doc, ref } = await withImage();
    const icc = doc.context.register(PDFRawStream.of(doc.context.obj({ N: 3 }) as PDFDict, new Uint8Array(4)));
    (doc.context.lookup(ref) as PDFRawStream).dict.set(PDFName.of('ColorSpace'), doc.context.obj([PDFName.of('ICCBased'), icc]));
    expect((await compressImages(doc, 'light', halve)).recoded).toBe(1);
  });
  it('reports progress', async () => {
    const { doc } = await withImage();
    const seen: number[] = [];
    await compressImages(doc, 'light', halve, (f) => seen.push(f));
    expect(seen).toEqual([1]);
  });
});

describe('compress op', () => {
  it('hands back the original bytes when nothing got smaller', async () => {
    const d = await PDFDocument.create();
    d.addPage([100, 100]);
    const bytes = await d.save();
    const out = await runPdf({ op: 'compress', file: new Blob([bytes as BlobPart]), level: 'strong' }, undefined, halve);
    expect(out.compress).toMatchObject({ images: 0, recoded: 0 });
    expect(Array.from(out.files[0].bytes)).toEqual(Array.from(bytes));
  });
  it('says so when the browser cannot re-encode pictures', async () => {
    const { doc } = await withImage();
    await expect(runPdf({ op: 'compress', file: new Blob([(await doc.save()) as BlobPart]), level: 'light' })).rejects.toThrow(/cannot shrink/);
  });
  it('saves a valid PDF with the same pages and reports the counts', async () => {
    const { doc } = await withImage();
    const bytes = await doc.save();
    const out = await runPdf({ op: 'compress', file: new Blob([bytes as BlobPart]), level: 'balanced' }, undefined, halve);
    expect(out.compress).toMatchObject({ images: 1, recoded: 1, inputBytes: bytes.length });
    expect((await PDFDocument.load(out.files[0].bytes)).getPageCount()).toBe(1);
    expect(out.files[0].bytes.length).toBeLessThan(bytes.length);
  });
});
