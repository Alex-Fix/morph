import { ToolError } from '../../../core/tool-runner/tool-runner';
import { Rect, Transform, checkOutput, fitLimit, turnedSize } from '../domain/edit';

export interface Source { bitmap: ImageBitmap; width: number; height: number }

export async function decode(file: Blob): Promise<Source> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { bitmap, width: bitmap.width, height: bitmap.height };
  } catch {
    throw new ToolError('This browser cannot read that image. Try a PNG, JPEG or WebP file.', 'decode_failed');
  }
}

function canvas(w: number, h: number): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new ToolError('Canvas is not available in this browser.', 'canvas_unavailable');
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/** Draws the image with turns and flips applied, scaled down if it would exceed canvas limits. */
export function transformed(src: Source, t: Transform): HTMLCanvasElement {
  const size = turnedSize(src.width, src.height, t.turns);
  const fit = fitLimit(size.w, size.h);
  const ctx = canvas(fit.w, fit.h);
  const k = fit.w / size.w;
  ctx.translate(fit.w / 2, fit.h / 2);
  ctx.rotate((t.turns * Math.PI) / 2);
  ctx.scale(t.flipH ? -1 : 1, t.flipV ? -1 : 1);
  ctx.scale(k, k);
  ctx.drawImage(src.bitmap, -src.width / 2, -src.height / 2);
  return ctx.canvas;
}

export function cropped(from: HTMLCanvasElement, r: Rect): HTMLCanvasElement {
  checkOutput(r.w, r.h);
  const ctx = canvas(r.w, r.h);
  ctx.drawImage(from, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  return ctx.canvas;
}

/** A square icon of the given size cut from the middle of the image. */
export function squareIcon(src: Source, size: number): HTMLCanvasElement {
  const side = Math.min(src.width, src.height);
  const ctx = canvas(size, size);
  ctx.drawImage(src.bitmap, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, size, size);
  return ctx.canvas;
}

export function toBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b && b.type === type ? resolve(b) : reject(new ToolError(b ? `This browser cannot save ${type}.` : 'This image is too large for this browser to save. Try a smaller size.', 'encode_failed'))), type, quality),
  );
}
