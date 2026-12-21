import { BgError, classifyDecodeError } from './bg-model';
import { fitWithin } from './bg-image';

/** DOM helpers: decoding the picture and getting pixels out of and into canvases. Kept apart from the pure maths. */
export interface Decoded { bitmap: ImageBitmap; width: number; height: number; scaled: boolean; originalWidth: number; originalHeight: number }

/** Reads the picture with its EXIF orientation applied; a picture whose longest side is over `maxSide` is decoded at the smaller size. */
export async function decodeImage(file: Blob, maxSide: number): Promise<Decoded> {
  try {
    let bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const originalWidth = bitmap.width;
    const originalHeight = bitmap.height;
    const fit = fitWithin(originalWidth, originalHeight, maxSide);
    if (fit.scaled) {
      bitmap.close();
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image', resizeWidth: fit.width, resizeHeight: fit.height, resizeQuality: 'high' });
    }
    return { bitmap, width: bitmap.width, height: bitmap.height, scaled: fit.scaled, originalWidth, originalHeight };
  } catch (e) {
    throw new BgError(classifyDecodeError(e));
  }
}

function context(w: number, h: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new BgError('memory');
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/** The picture scaled to w x h (halving steps first, so a big picture is averaged, not skipped over) as RGBA pixels. */
export function pixelsAt(bitmap: ImageBitmap, w: number, h: number): Uint8ClampedArray {
  if (bitmap.width === 0 || bitmap.height === 0) throw new BgError('image'); // a closed bitmap reports 0 x 0
  let source: CanvasImageSource = bitmap;
  let sw = bitmap.width;
  let sh = bitmap.height;
  while (sw / 2 >= w && sh / 2 >= h) {
    const nw = Math.max(w, Math.ceil(sw / 2));
    const nh = Math.max(h, Math.ceil(sh / 2));
    const step = context(nw, nh);
    step.drawImage(source, 0, 0, nw, nh);
    source = step.canvas;
    sw = nw;
    sh = nh;
  }
  const ctx = context(w, h);
  ctx.drawImage(source, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

export function drawPixels(canvas: HTMLCanvasElement, rgba: Uint8ClampedArray, w: number, h: number): void {
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  canvas.getContext('2d')!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
}

export function encode(rgba: Uint8ClampedArray, w: number, h: number, type: 'image/png' | 'image/webp'): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new BgError('memory'))), type, type === 'image/webp' ? 0.95 : undefined));
}
