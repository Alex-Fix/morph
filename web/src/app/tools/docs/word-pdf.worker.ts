/// <reference lib="webworker" />
import { ToolError } from '../../core/tool-runner/tool-runner';
import { serveTool } from '../../core/tool-runner/worker-host';
import { WordPdfHost, WordPdfJob, WordPdfResult, docxToPdf } from './docx-pdf';

const loaded = new Map<string, Promise<Uint8Array>>();

async function fetchFont(url: string): Promise<Uint8Array> {
  let bytes: Uint8Array | null = null;
  try {
    const r = await fetch(url);
    if (r.ok) bytes = new Uint8Array(await r.arrayBuffer());
  } catch { /* offline */ }
  // A TrueType file starts with 00 01 00 00; anything else is an error page.
  if (!bytes || bytes.length < 1000 || bytes[0] !== 0 || bytes[1] !== 1) throw new ToolError('The fonts for the PDF could not be loaded. Connect to the internet once; they are saved for next time.', 'assets');
  return bytes;
}

const host: WordPdfHost = {
  loadFont(url) {
    let font = loaded.get(url);
    if (!font) {
      loaded.set(url, (font = fetchFont(url)));
      font.catch(() => loaded.delete(url));
    }
    return font;
  },
  async redraw(bytes, type, { crop, turn }) {
    if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
    const mime = type === 'png' ? 'image/png' : 'image/jpeg';
    const picture = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }));
    const { l, t, r, b } = crop ?? { l: 0, t: 0, r: 0, b: 0 };
    const w = Math.max(1, Math.floor(picture.width * (1 - l - r)));
    const h = Math.max(1, Math.floor(picture.height * (1 - t - b)));
    const side = turn === 90 || turn === 270;
    const canvas = new OffscreenCanvas(side ? h : w, side ? w : h);
    const ctx = canvas.getContext('2d')!;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(((turn ?? 0) * Math.PI) / 180);
    ctx.drawImage(picture, Math.ceil(picture.width * l), Math.ceil(picture.height * t), w, h, -w / 2, -h / 2, w, h);
    picture.close();
    const out = await canvas.convertToBlob({ type: mime, quality: 0.92 });
    return new Uint8Array(await out.arrayBuffer());
  },
};

serveTool<WordPdfJob, WordPdfResult>((job, progress) => docxToPdf(job, host, progress));
