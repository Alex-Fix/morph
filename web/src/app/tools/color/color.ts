export interface Rgb { r: number; g: number; b: number }

export class ColorError extends Error {}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

export function parseColor(input: string): Rgb {
  const s = input.trim().toLowerCase();
  let m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (m) {
    const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  const args = (name: string) => {
    const r = new RegExp(`^${name}\\(\\s*([^)]+)\\)$`).exec(s);
    return r ? r[1].split(/[\s,/]+/).filter(Boolean) : null;
  };
  const n = (t: string, scale = 1) => (t.endsWith('%') ? (parseFloat(t) / 100) * scale : parseFloat(t));
  let a = args('rgba?');
  if (a && a.length >= 3) {
    const v = a.slice(0, 3).map((t) => Math.round(n(t, 255)));
    if (v.every((x) => x >= 0 && x <= 255)) return { r: v[0], g: v[1], b: v[2] };
  }
  a = args('hsla?');
  if (a && a.length >= 3) return checked(hslToRgb(parseFloat(a[0]), n(a[1], 1) / (a[1].endsWith('%') ? 1 : 100), n(a[2], 1) / (a[2].endsWith('%') ? 1 : 100)));
  a = args('oklch');
  if (a && a.length >= 3) return checked(oklchToRgb(n(a[0], 1), parseFloat(a[1]), parseFloat(a[2])));
  throw new ColorError('Use a color like #0066cc, rgb(0, 102, 204), hsl(210, 100%, 40%) or oklch(0.52 0.17 255).');
}

/** Rejects NaN and clamps to the 0-255 range, so odd input never produces a broken color. */
function checked(c: Rgb): Rgb {
  if (![c.r, c.g, c.b].every(Number.isFinite)) throw new ColorError('That color has a value I cannot read.');
  return { r: clamp(c.r, 0, 255), g: clamp(c.g, 0, 255), b: clamp(c.b, 0, 255) };
}

export function toHex({ r, g, b }: Rgb): string {
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function rgbToHsl({ r, g, b }: Rgb): { h: number; s: number; l: number } {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  return { r: Math.round((r1 + m) * 255), g: Math.round((g1 + m) * 255), b: Math.round((b1 + m) * 255) };
}

export function rgbToOklch({ r, g, b }: Rgb): { l: number; c: number; h: number } {
  const [R, G, B] = [r, g, b].map((x) => lin(x / 255));
  const l_ = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m_ = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s_ = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  const c = Math.hypot(a, bb);
  return { l: L, c, h: c < 1e-4 ? 0 : ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
}

export function oklchToRgb(l: number, c: number, h: number): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const R = 4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_;
  const G = -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_;
  const B = -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_;
  return { r: Math.round(clamp(gam(R), 0, 1) * 255), g: Math.round(clamp(gam(G), 0, 1) * 255), b: Math.round(clamp(gam(B), 0, 1) * 255) };
}

export interface ColorFormats { hex: string; rgb: string; hsl: string; oklch: string }

export function formatColor(c: Rgb): ColorFormats {
  const hsl = rgbToHsl(c);
  const ok = rgbToOklch(c);
  return {
    hex: toHex(c),
    rgb: `rgb(${c.r}, ${c.g}, ${c.b})`,
    hsl: `hsl(${Math.round(hsl.h)}, ${Math.round(hsl.s * 100)}%, ${Math.round(hsl.l * 100)}%)`,
    oklch: `oklch(${(ok.l * 100).toFixed(1)}% ${ok.c.toFixed(3)} ${ok.h.toFixed(1)})`,
  };
}

export function luminance({ r, g, b }: Rgb): number {
  return 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
}

export interface Contrast { ratio: number; aaNormal: boolean; aaLarge: boolean; aaaNormal: boolean; aaaLarge: boolean }

/** WCAG 2.x contrast ratio between two colors. */
export function contrast(fg: Rgb, bg: Rgb): Contrast {
  const a = luminance(fg), b = luminance(bg);
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return { ratio, aaNormal: ratio >= 4.5, aaLarge: ratio >= 3, aaaNormal: ratio >= 7, aaaLarge: ratio >= 4.5 };
}

/**
 * The closest color to `color` that reaches `target` against `other`, found by changing only its lightness (OKLCH), so the hue
 * and richness stay as they are. Returns null when no lightness reaches the ratio.
 */
export function nearestPassing(color: Rgb, other: Rgb, target: number): { color: Rgb; ratio: number } | null {
  const ok = rgbToOklch(color);
  const at = (l: number): Rgb => oklchToRgb(l, ok.c, ok.h);
  const passes = (c: Rgb) => contrast(c, other).ratio >= target;
  if (passes(color)) return { color, ratio: contrast(color, other).ratio };
  let best: { color: Rgb; delta: number } | null = null;
  for (const end of [0, 1]) {
    // Walk towards black or white in small steps: clipping at the edges of the color range means passing is not smooth.
    let prev = ok.l;
    let found: number | null = null;
    for (let i = 1; i <= 50; i++) {
      const l = ok.l + ((end - ok.l) * i) / 50;
      if (passes(at(l))) { found = l; break; }
      prev = l;
    }
    let c: Rgb | null = null;
    if (found !== null) {
      let near = prev, far = found;
      for (let i = 0; i < 24; i++) {
        const mid = (near + far) / 2;
        if (passes(at(mid))) far = mid; else near = mid;
      }
      c = at(far);
    } else {
      const pure: Rgb = end === 0 ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 }; // no tint of this hue works; plain black or white may
      if (passes(pure)) c = pure;
    }
    if (c && passes(c)) {
      const delta = Math.abs(rgbToOklch(c).l - ok.l);
      if (!best || delta < best.delta) best = { color: c, delta };
    }
  }
  return best ? { color: best.color, ratio: contrast(best.color, other).ratio } : null;
}
