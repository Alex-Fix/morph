import { Recode } from './pdf-compress';

/** Whether this browser (worker) can decode and encode JPEGs without a page: Chrome, Edge and Firefox can, older Safari cannot. */
export function jpegRecodeSupported(): boolean {
  return typeof createImageBitmap === 'function' && typeof OffscreenCanvas !== 'undefined';
}

/** Browser implementation of `Recode` (works in a worker): decode with createImageBitmap (already at the smaller size), draw on an OffscreenCanvas, encode as JPEG. */
export const recodeJpeg: Recode = async (jpeg, { width, height, maxSide, quality }) => {
  if (!jpegRecodeSupported()) return null;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  // Decoding straight to the target size keeps memory small and uses the browser's high quality resampling.
  // A PDF ignores the orientation tag of a JPEG, so the picture is decoded as stored.
  const bitmap = await createImageBitmap(new Blob([jpeg as BlobPart], { type: 'image/jpeg' }), { imageOrientation: 'none', resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
  try {
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality });
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: w, height: h };
  } finally {
    bitmap.close();
  }
};
