/** Decodes an image file and returns its pixels scaled down to at most `max` pixels on the longest side. */
export async function readPixels(file: Blob, max = 160): Promise<Uint8ClampedArray> {
  const bitmap = await open(file);
  try {
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h).data;
  } finally {
    bitmap.close();
  }
}

/** createImageBitmap cannot read SVG files, so those go through an image element (blob: images are allowed by the page policy). */
async function open(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch (e) {
    if (file.type !== 'image/svg+xml') throw e;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return await createImageBitmap(img, { resizeWidth: img.naturalWidth || 300, resizeHeight: img.naturalHeight || 150 });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
