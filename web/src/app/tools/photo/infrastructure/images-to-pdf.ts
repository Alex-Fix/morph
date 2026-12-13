import { PDFDocument } from 'pdf-lib';
import { PageSize, limitPixels, pageFor } from '../domain/photo';
import { decode, reencode } from './canvas';

/** One page per image, in order. Images are re-encoded as JPEG so rotation is right and metadata is dropped. */
export async function imagesToPdf(files: readonly Blob[], size: PageSize, onProgress?: (done: number) => void): Promise<Blob> {
  const doc = await PDFDocument.create();
  let done = 0;
  for (const f of files) {
    const d = await decode(f);
    try {
      const lim = limitPixels(d.width, d.height);
      const jpg = await reencode(d.bitmap, lim.width, lim.height, 'jpeg', 0.92);
      const img = await doc.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
      const p = pageFor(size, lim.width, lim.height);
      doc.addPage([p.width, p.height]).drawImage(img, { x: p.x, y: p.y, width: p.w, height: p.h });
    } finally {
      d.bitmap.close();
    }
    onProgress?.(++done);
  }
  const bytes = await doc.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}
