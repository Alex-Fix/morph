export const MAX_EDGE = 8192;
/** iOS Safari historically refuses canvases above about 16.7 million pixels. */
export const MAX_PIXELS = 16_000_000;

export class PhotoError extends Error {}

export interface SizeOptions {
  width: number | null;
  height: number | null;
  keepRatio: boolean;
}

/** Output size for a resize. Missing or invalid dimensions follow the original (or the ratio). */
export function targetSize(w: number, h: number, o: SizeOptions): { width: number; height: number } {
  const clean = (n: number | null) => (n !== null && Number.isFinite(n) && n >= 1 ? Math.round(n) : null);
  const tw = clean(o.width);
  const th = clean(o.height);
  let width = w;
  let height = h;
  if (o.keepRatio) {
    if (tw !== null && th !== null) {
      const s = Math.min(tw / w, th / h);
      width = Math.max(1, Math.round(w * s));
      height = Math.max(1, Math.round(h * s));
    } else if (tw !== null) {
      width = tw;
      height = Math.max(1, Math.round((h * tw) / w));
    } else if (th !== null) {
      height = th;
      width = Math.max(1, Math.round((w * th) / h));
    }
  } else {
    width = tw ?? w;
    height = th ?? h;
  }
  if (width > MAX_EDGE || height > MAX_EDGE || width * height > MAX_PIXELS) {
    throw new PhotoError('That size is too large for a browser to handle. Try a smaller size.');
  }
  return { width, height };
}

/** Scales a size down (keeping its ratio) so it fits the canvas limits. Never scales up. */
export function limitPixels(w: number, h: number): { width: number; height: number; scaled: boolean } {
  const s = Math.min(1, MAX_EDGE / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)));
  if (s >= 1) return { width: w, height: h, scaled: false };
  return { width: Math.max(1, Math.floor(w * s)), height: Math.max(1, Math.floor(h * s)), scaled: true };
}

export type OutFormat = 'jpeg' | 'webp' | 'png';
export const MIME: Record<OutFormat, string> = { jpeg: 'image/jpeg', webp: 'image/webp', png: 'image/png' };
export const EXT: Record<OutFormat, string> = { jpeg: 'jpg', webp: 'webp', png: 'png' };

export function baseName(name: string): string {
  const dot = name.lastIndexOf('.');
  return (dot > 0 ? name.slice(0, dot) : name).trim() || 'image';
}

export function fileName(input: string, suffix: string, f: OutFormat): string {
  return `${baseName(input)}-${suffix}.${EXT[f]}`;
}

export type PageSize = 'fit' | 'a4' | 'letter';

/** PDF page size in points. 'fit' makes each page exactly the image (at 72 dpi). */
export function pageFor(size: PageSize, imgW: number, imgH: number): { width: number; height: number; x: number; y: number; w: number; h: number } {
  if (size === 'fit') {
    // PDF pages top out at 14400 points; very large photos are scaled down to fit.
    const k = Math.min(1, 14400 / Math.max(imgW, imgH));
    const w = imgW * k, h = imgH * k;
    return { width: w, height: h, x: 0, y: 0, w, h };
  }
  const [pw, ph] = size === 'a4' ? [595.28, 841.89] : [612, 792];
  const landscape = imgW > imgH;
  const width = landscape ? ph : pw;
  const height = landscape ? pw : ph;
  const margin = 24;
  const s = Math.min((width - margin * 2) / imgW, (height - margin * 2) / imgH);
  const w = imgW * s;
  const h = imgH * s;
  return { width, height, x: (width - w) / 2, y: (height - h) / 2, w, h };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
