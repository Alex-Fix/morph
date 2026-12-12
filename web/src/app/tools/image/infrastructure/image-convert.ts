import { ToolError } from '../../../core/tool-runner/tool-runner';
import { clampQuality, ImageJob, ImageResult, mimeOf, supportsQuality } from '../domain/image-format';

/** Browser-native conversion. Runs inside the worker. */
export async function convertImage(job: ImageJob): Promise<ImageResult> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(job.blob);
  } catch {
    throw new ToolError('This image could not be decoded.', 'decode_failed');
  }
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ToolError('Canvas is not available in this browser.', 'canvas_unavailable');
    if (job.to === 'jpeg') {
      // JPEG has no alpha: flatten onto white instead of black.
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0);
    const type = mimeOf(job.to);
    const blob = await canvas.convertToBlob(
      supportsQuality(job.to) ? { type, quality: clampQuality(job.quality) } : { type },
    );
    if (blob.type !== type) throw new ToolError(`This browser cannot encode ${job.to.toUpperCase()}.`, 'encode_unsupported');
    return { blob, width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}
