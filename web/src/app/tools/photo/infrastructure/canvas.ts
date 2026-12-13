import { ToolError } from '../../../core/tool-runner/tool-runner';
import { MIME, OutFormat } from '../domain/photo';

export interface Decoded { bitmap: ImageBitmap; width: number; height: number }

/** Decodes an image the browser understands, applying its EXIF rotation. */
export async function decode(file: Blob): Promise<Decoded> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return { bitmap, width: bitmap.width, height: bitmap.height };
  } catch {
    throw new ToolError('This browser cannot read that image. Try a PNG, JPEG or WebP file.', 'decode_failed');
  }
}

/**
 * Draws onto a fresh canvas and encodes it. The output never carries the original's
 * metadata (EXIF, GPS, camera info), because only the pixels are copied.
 */
export async function reencode(bitmap: ImageBitmap, width: number, height: number, format: OutFormat, quality: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ToolError('Canvas is not available in this browser.', 'canvas_unavailable');
  if (format === 'jpeg') {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  const type = MIME[format];
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, format === 'png' ? undefined : quality));
  canvas.width = canvas.height = 0;
  if (!blob) throw new ToolError('This image is too large for this browser to process. Try a smaller size.', 'canvas_failed');
  if (blob.type !== type) throw new ToolError(`This browser cannot encode ${format.toUpperCase()}.`, 'encode_unsupported');
  return blob;
}
