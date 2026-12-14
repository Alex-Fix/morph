import { Rgb, toHex } from './color';

export interface PaletteColor { rgb: Rgb; hex: string; /** Share of the visible pixels, 0 to 1. */ share: number }

interface Box { colors: { r: number; g: number; b: number; n: number }[]; n: number }

const span = (b: Box, ch: 'r' | 'g' | 'b') => { let lo = 255, hi = 0; for (const c of b.colors) { lo = Math.min(lo, c[ch]); hi = Math.max(hi, c[ch]); } return hi - lo; };

/**
 * The main colors of an image by median cut. `data` is RGBA pixels (a canvas ImageData); transparent pixels are skipped.
 * Colors are grouped at 5 bits per channel first, which keeps it fast.
 */
export function extractPalette(data: ArrayLike<number>, count = 6): PaletteColor[] {
  const hist = new Map<number, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 125) continue;
    const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
    const h = hist.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    h.n++; h.r += data[i]; h.g += data[i + 1]; h.b += data[i + 2];
    hist.set(key, h);
    total++;
  }
  if (total === 0) return [];
  // Each group keeps the true average of its pixels, not the middle of its bucket.
  const colors = [...hist.values()].map((h) => ({ r: h.r / h.n, g: h.g / h.n, b: h.b / h.n, n: h.n }));
  const boxes: Box[] = [{ colors, n: total }];
  const want = Math.max(1, Math.min(12, Math.round(count)));
  while (boxes.length < want) {
    // Split the box that has the most pixels spread over the widest color range.
    let best = -1, bestScore = 0;
    boxes.forEach((b, i) => {
      if (b.colors.length < 2) return;
      const score = b.n * Math.max(span(b, 'r'), span(b, 'g'), span(b, 'b'));
      if (score > bestScore) { best = i; bestScore = score; }
    });
    if (best < 0) break;
    const box = boxes[best];
    const ch = (['r', 'g', 'b'] as const).reduce((a, c) => (span(box, c) > span(box, a) ? c : a), 'r' as 'r' | 'g' | 'b');
    const sorted = [...box.colors].sort((a, b) => a[ch] - b[ch]);
    let acc = 0, cut = 1;
    for (let i = 0; i < sorted.length - 1; i++) { acc += sorted[i].n; cut = i + 1; if (acc >= box.n / 2) break; }
    const a = sorted.slice(0, cut), b = sorted.slice(cut);
    const sum = (l: typeof a) => l.reduce((s, c) => s + c.n, 0);
    boxes.splice(best, 1, { colors: a, n: sum(a) }, { colors: b, n: sum(b) });
  }
  const out = boxes.map((b) => {
    const rgb = {
      r: Math.round(b.colors.reduce((s, c) => s + c.r * c.n, 0) / b.n),
      g: Math.round(b.colors.reduce((s, c) => s + c.g * c.n, 0) / b.n),
      b: Math.round(b.colors.reduce((s, c) => s + c.b * c.n, 0) / b.n),
    };
    return { rgb, hex: toHex(rgb), share: b.n / total };
  });
  return out.sort((x, y) => y.share - x.share);
}
