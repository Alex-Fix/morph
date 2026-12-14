export class EditError extends Error {}

export const MAX_EDGE = 8192;
export const MAX_PIXELS = 16_000_000;

export interface Rect { x: number; y: number; w: number; h: number }
export type Aspect = 'free' | '1:1' | '4:3' | '3:2' | '16:9' | '9:16';
export const ASPECTS: readonly Aspect[] = ['free', '1:1', '4:3', '3:2', '16:9', '9:16'];

export interface Transform {
  /** Quarter turns clockwise, 0..3. */
  turns: number;
  flipH: boolean;
  flipV: boolean;
}

/** Image size after the quarter turns are applied. */
export function turnedSize(w: number, h: number, turns: number): { w: number; h: number } {
  return turns % 2 === 0 ? { w, h } : { w: h, h: w };
}

export function aspectRatio(a: Aspect): number | null {
  if (a === 'free') return null;
  const [x, y] = a.split(':').map(Number);
  return x / y;
}

/** Keeps a crop rectangle whole-pixel, at least 1x1, and inside the image. */
export function clampRect(r: Rect, imgW: number, imgH: number): Rect {
  const w = Math.min(imgW, Math.max(1, Math.round(r.w) || 1));
  const h = Math.min(imgH, Math.max(1, Math.round(r.h) || 1));
  const x = Math.min(imgW - w, Math.max(0, Math.round(r.x) || 0));
  const y = Math.min(imgH - h, Math.max(0, Math.round(r.y) || 0));
  return { x, y, w, h };
}

/** The largest centered rectangle with the given ratio (or the whole image for 'free'). */
export function centeredCrop(imgW: number, imgH: number, a: Aspect): Rect {
  const r = aspectRatio(a);
  if (r === null) return { x: 0, y: 0, w: imgW, h: imgH };
  let w = imgW;
  let h = Math.round(w / r);
  if (h > imgH) { h = imgH; w = Math.round(h * r); }
  return clampRect({ x: (imgW - w) / 2, y: (imgH - h) / 2, w, h }, imgW, imgH);
}

/** Size after a crop, capped so the canvas stays within what browsers (iOS in particular) allow. */
export function checkOutput(w: number, h: number) {
  if (w > MAX_EDGE || h > MAX_EDGE || w * h > MAX_PIXELS) throw new EditError('That image is too large for this browser to edit. Try a smaller crop.');
}

/** Largest size with the same ratio that fits the limit, never enlarging. */
export function fitLimit(w: number, h: number): { w: number; h: number; scaled: boolean } {
  const s = Math.min(1, MAX_EDGE / Math.max(w, h), Math.sqrt(MAX_PIXELS / (w * h)));
  return s >= 1 ? { w, h, scaled: false } : { w: Math.max(1, Math.floor(w * s)), h: Math.max(1, Math.floor(h * s)), scaled: true };
}

export function baseName(name: string): string {
  const dot = name.lastIndexOf('.');
  return (dot > 0 ? name.slice(0, dot) : name).trim() || 'image';
}

export const ICON_SIZES = [16, 32, 48, 180, 192, 512] as const;
export const ICO_SIZES = [16, 32, 48] as const;

/** Builds a .ico file whose images are PNGs (supported by every current browser). */
export function buildIco(images: readonly { size: number; png: Uint8Array }[]): Uint8Array {
  const head = 6 + images.length * 16;
  const total = images.reduce((n, i) => n + i.png.length, head);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint16(0, 0, true);
  v.setUint16(2, 1, true);
  v.setUint16(4, images.length, true);
  let offset = head;
  images.forEach((img, i) => {
    const p = 6 + i * 16;
    out[p] = img.size >= 256 ? 0 : img.size;
    out[p + 1] = img.size >= 256 ? 0 : img.size;
    v.setUint16(p + 4, 1, true);
    v.setUint16(p + 6, 32, true);
    v.setUint32(p + 8, img.png.length, true);
    v.setUint32(p + 12, offset, true);
    out.set(img.png, offset);
    offset += img.png.length;
  });
  return out;
}

export const HTML_SNIPPET = `<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">`;
