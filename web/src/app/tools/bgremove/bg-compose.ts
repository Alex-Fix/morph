/** Puts the mask on the picture. Pure: RGBA in, RGBA out (straight, not premultiplied, as canvas ImageData). */

export type Background =
  | { kind: 'transparent' }
  | { kind: 'color'; rgb: readonly [number, number, number] }
  /** The original picture, blurred. `amount` 1..10 is the blur size relative to the picture. */
  | { kind: 'blur'; amount: number };

/** "#rrggbb" or "#rgb" to numbers, or null. */
export function parseHexColor(text: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export const toHex = (rgb: readonly number[]): string => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** Blur radius in pixels for the 1..10 amount on a picture whose longest side is `side`. */
export const blurRadius = (amount: number, side: number): number => Math.max(1, Math.round((Math.max(0, amount) * side) / 250));

/** Running-sum box blur of the R, G and B channels of an interleaved RGBA buffer (edges clamped); alpha is left alone. Three passes look like a gaussian. */
export function blurRgba(rgba: Uint8ClampedArray, w: number, h: number, radius: number): void {
  const r = Math.min(Math.floor(radius), Math.floor((Math.min(w, h) - 1) / 2));
  if (r < 1) return;
  const size = 2 * r + 1;
  const line = new Float32Array(Math.max(w, h));
  const run = (start: number, stride: number, n: number, c: number) => {
    let sum = rgba[start + c] * r;
    for (let i = 0; i <= r; i++) sum += rgba[start + Math.min(n - 1, i) * stride + c];
    for (let i = 0; i < n; i++) {
      line[i] = sum / size;
      sum += rgba[start + Math.min(n - 1, i + r + 1) * stride + c] - rgba[start + Math.max(0, i - r) * stride + c];
    }
    for (let i = 0; i < n; i++) rgba[start + i * stride + c] = line[i];
  };
  for (let pass = 0; pass < 3; pass++) {
    for (let c = 0; c < 3; c++) {
      for (let y = 0; y < h; y++) run(y * w * 4, 4, w, c);
      for (let x = 0; x < w; x++) run(x * 4, w * 4, h, c);
    }
  }
}

/** The picture with its background replaced. `mask` has one value per pixel (255 = keep). The source is not changed. */
export function compose(src: Uint8ClampedArray | Uint8Array, mask: Uint8Array, w: number, h: number, bg: Background): Uint8ClampedArray {
  const n = w * h;
  if (src.length < n * 4 || mask.length < n) throw new RangeError('Picture and mask do not match');
  const out = new Uint8ClampedArray(n * 4);
  if (bg.kind === 'transparent') {
    for (let i = 0; i < n; i++) {
      const a = Math.round((mask[i] * src[i * 4 + 3]) / 255);
      if (a === 0) continue; // fully removed pixels stay 0,0,0,0: nothing of the old background hides in the file
      out[i * 4] = src[i * 4];
      out[i * 4 + 1] = src[i * 4 + 1];
      out[i * 4 + 2] = src[i * 4 + 2];
      out[i * 4 + 3] = a;
    }
    return out;
  }
  let back: Uint8ClampedArray | null = null;
  if (bg.kind === 'blur') {
    back = new Uint8ClampedArray(src.subarray(0, n * 4));
    // A see-through source pixel would blur in as black; show it against white first, like the model sees it.
    for (let i = 0; i < n; i++) {
      const a = back[i * 4 + 3];
      if (a === 255) continue;
      for (let c = 0; c < 3; c++) back[i * 4 + c] = (back[i * 4 + c] * a + 255 * (255 - a)) / 255;
      back[i * 4 + 3] = 255;
    }
    blurRgba(back, w, h, blurRadius(bg.amount, Math.max(w, h)));
  }
  for (let i = 0; i < n; i++) {
    const a = (mask[i] * src[i * 4 + 3]) / 65025; // 0..1, the picture's own transparency counts too
    for (let c = 0; c < 3; c++) {
      const back_c = back ? back[i * 4 + c] : bg.kind === 'color' ? bg.rgb[c] : 0;
      out[i * 4 + c] = src[i * 4 + c] * a + back_c * (1 - a);
    }
    out[i * 4 + 3] = 255;
  }
  return out;
}
