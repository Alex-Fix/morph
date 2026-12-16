import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFObject } from 'pdf-lib';

export type CompressLevel = 'light' | 'balanced' | 'strong';

/** How far each level shrinks pictures: the longest side in pixels and the JPEG quality (0 to 1). */
export const LEVELS: Record<CompressLevel, { maxSide: number; quality: number }> = {
  light: { maxSide: 2400, quality: 0.8 },
  balanced: { maxSide: 1600, quality: 0.65 },
  strong: { maxSide: 1100, quality: 0.5 },
};

/** Pictures with more pixels than this are left alone: decoding them could exhaust the memory of the tab. */
export const MAX_PIXELS = 64_000_000;
/** Pictures smaller than this are left alone: re-encoding them saves almost nothing. */
export const MIN_IMAGE_BYTES = 20 * 1024;
/** A picture is replaced only when the new one is at least this much smaller. */
export const MIN_GAIN = 0.05;

export interface RecodeOptions { width: number; height: number; maxSide: number; quality: number }
export interface Recoded { bytes: Uint8Array; width: number; height: number }
/** Decodes a JPEG, shrinks it and encodes it again; null when it cannot be done. The browser implementation lives in jpeg-recode.ts. */
export type Recode = (jpeg: Uint8Array, opts: RecodeOptions) => Promise<Recoded | null>;

export interface CompressStats { images: number; recoded: number }

const name = (o: PDFObject | undefined): string | null => (o instanceof PDFName ? o.decodeText() : null);
const num = (o: PDFObject | undefined): number | null => (o instanceof PDFNumber ? o.asNumber() : null);

/** Whether a picture's colors are RGB (plain or an ICC profile with 3 components), so a re-encoded RGB JPEG shows the same colors. */
function simpleColorSpace(doc: PDFDocument, dict: PDFDict): boolean {
  const cs = dict.get(PDFName.of('ColorSpace'));
  const n = name(cs);
  if (n) return n === 'DeviceRGB'; // gray pictures are skipped: a canvas can only write 3-component JPEGs, which would turn masks and gray photos into RGB
  const resolved = cs instanceof PDFRef ? doc.context.lookup(cs) : cs;
  if (resolved instanceof PDFArray && resolved.size() === 2 && name(resolved.get(0)) === 'ICCBased') {
    const prof = doc.context.lookup(resolved.get(1));
    const dictOf = prof instanceof PDFRawStream ? prof.dict : null;
    const comps = dictOf ? num(dictOf.get(PDFName.of('N'))) : null;
    return comps === 3;
  }
  return false;
}

/** Pictures that serve as the soft mask or mask of another picture. They have to keep their own color space and size. */
function maskRefs(doc: PDFDocument): Set<PDFRef> {
  const set = new Set<PDFRef>();
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    for (const key of ['SMask', 'Mask']) {
      const v = obj.dict.get(PDFName.of(key));
      if (v instanceof PDFRef) set.add(v);
    }
  }
  return set;
}

/** The JPEG pictures that are worth re-encoding. */
function candidates(doc: PDFDocument): { ref: PDFRef; stream: PDFRawStream; width: number; height: number }[] {
  const out: { ref: PDFRef; stream: PDFRawStream; width: number; height: number }[] = [];
  const masks = maskRefs(doc);
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (masks.has(ref)) continue;
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict;
    if (name(d.get(PDFName.of('Subtype'))) !== 'Image') continue;
    if (name(d.get(PDFName.of('Filter'))) !== 'DCTDecode') continue; // only a single JPEG filter
    if (num(d.get(PDFName.of('BitsPerComponent'))) !== 8) continue;
    if (d.has(PDFName.of('Decode')) || d.has(PDFName.of('Mask')) || d.has(PDFName.of('ImageMask'))) continue;
    if (!simpleColorSpace(doc, d)) continue;
    const width = num(d.get(PDFName.of('Width')));
    const height = num(d.get(PDFName.of('Height')));
    if (!width || !height || width * height > MAX_PIXELS) continue;
    // A soft mask with a /Matte is pre-blended with the picture's colors, which a re-encode would change.
    const sm = d.get(PDFName.of('SMask'));
    const smObj = sm instanceof PDFRef ? doc.context.lookup(sm) : null;
    if (smObj instanceof PDFRawStream && smObj.dict.has(PDFName.of('Matte'))) continue;
    if (obj.getContentsSize() < MIN_IMAGE_BYTES) continue;
    out.push({ ref, stream: obj, width, height });
  }
  return out;
}

/** Re-encodes the large JPEG pictures of `doc` in place. Text, fonts and vector drawings are not touched. */
export async function compressImages(doc: PDFDocument, level: CompressLevel, recode: Recode, progress: (f: number) => void = () => undefined): Promise<CompressStats> {
  const { maxSide, quality } = LEVELS[level];
  const list = candidates(doc);
  let recoded = 0;
  for (const [i, c] of list.entries()) {
    const original = c.stream.getContents();
    let result: Recoded | null = null;
    try {
      result = await recode(original, { width: c.width, height: c.height, maxSide, quality });
    } catch {
      result = null; // a picture that cannot be decoded stays as it is
    }
    if (result && result.bytes.length <= original.length * (1 - MIN_GAIN)) {
      // Keep every other entry of the original (soft mask, optional content, structure, metadata, intent...) and change only what the new JPEG changes.
      const dict = c.stream.dict.clone(doc.context);
      dict.set(PDFName.of('Width'), PDFNumber.of(result.width));
      dict.set(PDFName.of('Height'), PDFNumber.of(result.height));
      dict.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
      dict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
      dict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
      dict.delete(PDFName.of('DecodeParms'));
      doc.context.assign(c.ref, PDFRawStream.of(dict, result.bytes));
      recoded++;
    }
    progress((i + 1) / list.length);
  }
  return { images: list.length, recoded };
}
