export type ImageFormat = 'png' | 'jpeg' | 'webp';

export const FORMATS: readonly ImageFormat[] = ['png', 'jpeg', 'webp'];

const MIME: Record<ImageFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
const EXT: Record<ImageFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' };
const LABEL: Record<ImageFormat, string> = { png: 'PNG', jpeg: 'JPEG', webp: 'WebP' };

export const DEFAULT_QUALITY = 0.85;

export interface ImageJob {
  blob: Blob;
  to: ImageFormat;
  /** 0..1, ignored for PNG. */
  quality: number;
}

export interface ImageResult {
  blob: Blob;
  width: number;
  height: number;
}

export const mimeOf = (f: ImageFormat) => MIME[f];
export const extOf = (f: ImageFormat) => EXT[f];
export const labelOf = (f: ImageFormat) => LABEL[f];

/** Lossy formats accept a quality setting. */
export const supportsQuality = (f: ImageFormat) => f !== 'png';

/** Detects a supported format from a MIME type, falling back to a file extension. */
export function detectFormat(mime: string, fileName = ''): ImageFormat | null {
  const m = mime.trim().toLowerCase();
  if (m === 'image/png') return 'png';
  if (m === 'image/jpeg' || m === 'image/jpg' || m === 'image/pjpeg') return 'jpeg';
  if (m === 'image/webp') return 'webp';
  if (m) return null;
  const dot = fileName.lastIndexOf('.');
  const ext = dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : '';
  if (ext === 'png') return 'png';
  if (ext === 'jpg' || ext === 'jpeg') return 'jpeg';
  if (ext === 'webp') return 'webp';
  return null;
}

/** Content-free converter id used in stats, e.g. "png-to-webp". */
export const converterId = (from: ImageFormat, to: ImageFormat) => `${from}-to-${to}`;

export function clampQuality(q: number): number {
  if (!Number.isFinite(q)) return DEFAULT_QUALITY;
  return Math.min(1, Math.max(0.01, q));
}

/** Suggested download name. Shown and used locally only; never sent anywhere. */
export function outputName(inputName: string, to: ImageFormat): string {
  const dot = inputName.lastIndexOf('.');
  const base = (dot > 0 ? inputName.slice(0, dot) : inputName).trim() || 'image';
  return `${base}.${extOf(to)}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
