import { OcrEngine, createOcrEngine } from '../../core/ocr/ocr';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { decode, reencode } from './canvas';
import { limitPixels } from './photo';
import { cleanOcrText } from './ocr-image';

/**
 * Reads the text of one image on this device. The picture is decoded (EXIF rotation applied), scaled down only if it exceeds the
 * canvas limits, and handed to the OCR engine as PNG, which the engine always understands. The engine runs in its own worker and is
 * stopped when `signal` aborts. Resolves to null when no text was found.
 */
export async function recognizeImage(file: Blob, language: string, signal?: AbortSignal, makeEngine: typeof createOcrEngine = createOcrEngine): Promise<string | null> {
  if (signal?.aborted) throw new ToolAbortedError();
  const d = await decode(file);
  let png: Blob;
  try {
    const size = limitPixels(d.width, d.height);
    png = await reencode(d.bitmap, size.width, size.height, 'png', 1);
  } finally {
    d.bitmap.close();
  }
  if (signal?.aborted) throw new ToolAbortedError();
  const engine: OcrEngine = await makeEngine(language, signal);
  const stop = () => void engine.terminate();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const read = await engine.recognize(png, signal);
    return cleanOcrText(read.text);
  } catch (e) {
    if (signal?.aborted) throw new ToolAbortedError();
    throw e;
  } finally {
    signal?.removeEventListener('abort', stop);
    await engine.terminate();
  }
}
