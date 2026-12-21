/** Mask maths: scaling the 320 x 320 mask up to the picture, edge refinement, brush edits. Pure: no DOM. All planes are row-major, one value per pixel. */

type Plane = Uint8Array | Int16Array;

/** Bilinear resize of one plane (pixel centres aligned, edges clamped). The result has the same type as the source. */
export function resizePlane<T extends Plane>(src: T, sw: number, sh: number, dw: number, dh: number): T {
  const out = new (src.constructor as new (n: number) => T)(dw * dh);
  if (sw === dw && sh === dh) { out.set(src); return out; }
  const xs = new Int32Array(dw);
  const xf = new Float32Array(dw);
  for (let x = 0; x < dw; x++) {
    const fx = Math.min(sw - 1, Math.max(0, ((x + 0.5) * sw) / dw - 0.5));
    xs[x] = Math.min(sw - 2 < 0 ? 0 : sw - 2, Math.floor(fx));
    xf[x] = sw === 1 ? 0 : fx - xs[x];
  }
  for (let y = 0; y < dh; y++) {
    const fy = Math.min(sh - 1, Math.max(0, ((y + 0.5) * sh) / dh - 0.5));
    const y0 = Math.min(sh - 2 < 0 ? 0 : sh - 2, Math.floor(fy));
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = sh === 1 ? 0 : fy - y0;
    const r0 = y0 * sw;
    const r1 = y1 * sw;
    for (let x = 0; x < dw; x++) {
      const x0 = xs[x];
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = xf[x];
      const top = src[r0 + x0] * (1 - wx) + src[r0 + x1] * wx;
      const bottom = src[r1 + x0] * (1 - wx) + src[r1 + x1] * wx;
      out[y * dw + x] = Math.round(top * (1 - wy) + bottom * wy);
    }
  }
  return out;
}

/**
 * Edge crispness 0..1. The upscaled model mask is soft along the edge; this pushes values toward 0 or 255 with a smoothstep
 * whose ramp narrows as the amount grows (0 leaves the mask as it is, 1 is almost a hard cut).
 */
export function sharpenMask(mask: Uint8Array, amount: number): void {
  const a = Math.min(1, Math.max(0, amount));
  if (a === 0) return;
  const half = Math.max(0.02, 0.5 * (1 - a)); // half the width of the ramp around 0.5
  const lo = 0.5 - half;
  const hi = 0.5 + half;
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const t = Math.min(1, Math.max(0, (i / 255 - lo) / (hi - lo)));
    lut[i] = Math.round(t * t * (3 - 2 * t) * 255);
  }
  for (let i = 0; i < mask.length; i++) mask[i] = lut[mask[i]];
}

/** One box blur pass along rows then columns with a running sum (edges clamped), radius in pixels. */
function boxBlurPass(plane: Uint8Array, w: number, h: number, r: number, tmp: Uint8Array): void {
  const size = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = plane[row] * r;
    for (let i = 0; i <= r; i++) sum += plane[row + Math.min(w - 1, i)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = Math.round(sum / size);
      sum += plane[row + Math.min(w - 1, x + r + 1)] - plane[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = tmp[x] * r;
    for (let i = 0; i <= r; i++) sum += tmp[Math.min(h - 1, i) * w + x];
    for (let y = 0; y < h; y++) {
      plane[y * w + x] = Math.round(sum / size);
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
}

/** Soft edge: roughly a gaussian of the given radius (in pixels), made of two box passes. Radius 0 does nothing. */
export function featherMask(mask: Uint8Array, w: number, h: number, radius: number): void {
  const r = Math.min(Math.round(radius / 1.4), Math.floor((Math.min(w, h) - 1) / 2));
  if (r < 1) return;
  const tmp = new Uint8Array(mask.length);
  boxBlurPass(mask, w, h, r, tmp);
  boxBlurPass(mask, w, h, r, tmp);
}

/** Feather radius in pixels for a 0..10 slider on a picture whose longest side is `side`: 10 is 1% of it. */
export const featherRadius = (amount: number, side: number): number => (Math.max(0, amount) * side) / 1000;

/** Brush edits: an Int16 plane. 0 = untouched, 255 = "keep this" (restore), -255 = "remove this" (erase). The last stroke over a pixel wins. */
export type BrushMode = 'restore' | 'erase';

export const KEEP = 255;
export const DROP = -255;

/** Paints a filled disc of the given radius (pixels of the edit plane) centred at (cx, cy). Returns true when any pixel changed. */
export function paintDisc(edit: Int16Array, w: number, h: number, cx: number, cy: number, radius: number, mode: BrushMode): boolean {
  const value = mode === 'restore' ? KEEP : DROP;
  const r = Math.max(0.5, radius);
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(h - 1, Math.ceil(cy + r));
  let changed = false;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy > r * r) continue;
      const i = y * w + x;
      if (edit[i] !== value) { edit[i] = value; changed = true; }
    }
  }
  return changed;
}

/** A stroke from one point to the next: discs spaced at most a third of the radius apart so there are no gaps. */
export function paintStroke(edit: Int16Array, w: number, h: number, from: { x: number; y: number }, to: { x: number; y: number }, radius: number, mode: BrushMode): boolean {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(dist / Math.max(1, radius / 3)));
  let changed = false;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (paintDisc(edit, w, h, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t, radius, mode)) changed = true;
  }
  return changed;
}

/** Applies the edits (scaled to the mask's size) on the mask: restore raises the value toward 255, erase lowers it toward 0, in proportion to the edit's strength. */
export function applyEdits(mask: Uint8Array, w: number, h: number, edit: Int16Array, ew: number, eh: number): void {
  const e = ew === w && eh === h ? edit : resizePlane(edit, ew, eh, w, h);
  for (let i = 0; i < mask.length; i++) {
    const v = e[i];
    if (v === 0) continue;
    mask[i] = v > 0 ? Math.max(mask[i], Math.round((v * 255) / KEEP)) : Math.round((mask[i] * (KEEP + v)) / KEEP);
  }
}

export interface MaskSettings { sharpness: number; feather: number }

/** The mask for a picture of w x h: model mask scaled up, crisped, edited and feathered, in this order. `edit` may be at another size (the preview's). */
export function buildMask(base: Uint8Array, bw: number, bh: number, w: number, h: number, settings: MaskSettings, edit?: { data: Int16Array; width: number; height: number }): Uint8Array {
  const mask = resizePlane(base, bw, bh, w, h);
  sharpenMask(mask, settings.sharpness);
  if (edit) applyEdits(mask, w, h, edit.data, edit.width, edit.height);
  featherMask(mask, w, h, featherRadius(settings.feather, Math.max(w, h)));
  return mask;
}
