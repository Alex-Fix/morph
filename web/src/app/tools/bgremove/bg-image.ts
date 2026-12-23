/** Limits and size arithmetic for the picture that goes in. Pure: no DOM. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** The longest side of the cut-out that comes out; bigger pictures are scaled down to it. */
export const MAX_SIDE = 4096;
/** The longest side of the on-screen preview (the preview is composed again on every change, the download is composed once). */
export const PREVIEW_SIDE = 1024;

export type InputKind = 'png' | 'jpeg' | 'webp';

const BY_MIME: Record<string, InputKind> = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/webp': 'webp' };
const BY_EXT: Record<string, InputKind> = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp' };

/** The kind of a PNG, JPEG or WebP file from its type, or from the extension when the type is empty. The name is only read here, never sent. */
export function detectKind(type: string, name: string): InputKind | null {
  const byType = BY_MIME[type.toLowerCase()];
  if (byType) return byType;
  if (type) return null;
  return BY_EXT[(/\.([A-Za-z0-9]+)$/.exec(name)?.[1] ?? '').toLowerCase()] ?? null;
}

export type InputProblem = 'type' | 'too-large' | 'empty';
export function checkInput(file: { type: string; name: string; size: number }): InputProblem | null {
  if (!detectKind(file.type, file.name)) return 'type';
  if (file.size <= 0) return 'empty';
  if (file.size > MAX_FILE_BYTES) return 'too-large';
  return null;
}

/** The size that fits inside `max` on the longest side, same shape, never bigger than the original, at least 1 pixel. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number; scaled: boolean } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height, scaled: false };
  const k = max / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)), scaled: true };
}

/** How many times bigger a small picture is drawn on screen: up to 4 times, until its longest side is about 480 pixels. */
export const viewZoom = (width: number, height: number): number => Math.min(4, Math.max(1, 480 / Math.max(width, height)));

export const formatBytes = (n: number): string => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

/** Output file name: the source name without its extension (or "image") plus "-cutout" and the extension. Used for the download only. */
export function outputName(source: string, ext: 'png' | 'webp'): string {
  const base = source.replace(/\.[^.\\/]*$/, '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').trim().slice(0, 80) || 'image';
  return `${base}-cutout.${ext}`;
}
