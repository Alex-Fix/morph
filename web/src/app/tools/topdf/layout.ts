/** Turns blocks of text into positioned lines on pages. Pure: text widths come from a measure function. */

export type FontKey = 'regular' | 'bold' | 'italic' | 'boldItalic' | 'code';
export interface Run { text: string; font: FontKey }

export type Block =
  | { kind: 'heading'; level: number; runs: Run[] }
  | { kind: 'paragraph'; runs: Run[] }
  | { kind: 'item'; depth: number; marker: string; runs: Run[] }
  | { kind: 'quote'; runs: Run[] }
  | { kind: 'code'; lines: string[] }
  | { kind: 'plain'; lines: string[]; font: FontKey }
  | { kind: 'rule' };

export type Measure = (text: string, font: FontKey, size: number) => number;

export interface LayoutOptions {
  width: number;
  height: number;
  margin: number;
  size: number;
  measure: Measure;
  footer?: boolean;
}

export interface Seg { text: string; font: FontKey; size: number; x: number }
export interface PLine {
  /** Distance from the top of the page to the text baseline. */
  y: number;
  segs: Seg[];
  bg?: { x: number; w: number; top: number; h: number };
  bar?: { x: number; top: number; h: number };
  rule?: { x: number; w: number };
}
export interface PPage { lines: PLine[] }

export const MAX_PAGES = 500;
export class LayoutError extends Error {}

const LINE = 1.35;
const HEADING_SCALE = [0, 1.8, 1.5, 1.25, 1.1, 1.05, 1];

interface Word { text: string; font: FontKey; space: boolean }

function words(runs: readonly Run[]): (Word | 'br')[] {
  const out: (Word | 'br')[] = [];
  for (const r of runs) {
    for (const part of r.text.split(/(\n|[ \t]+)/)) {
      if (part === '') continue;
      if (part === '\n') out.push('br');
      else out.push({ text: part, font: r.font, space: /^[ \t]+$/.test(part) });
    }
  }
  return out;
}

/** Greedy word wrap. Returns lines of segments (x relative to the left edge of the text area). */
export function wrap(runs: readonly Run[], size: number, maxWidth: number, measure: Measure, scaleFont?: (f: FontKey) => FontKey): Seg[][] {
  const lines: Seg[][] = [];
  let line: Seg[] = [];
  let x = 0;
  const flush = () => {
    while (line.length) {
      const last = line[line.length - 1];
      last.text = last.text.replace(/\s+$/, '');
      if (last.text === '') line.pop();
      else break;
    }
    lines.push(line);
    line = [];
    x = 0;
  };
  const push = (text: string, font: FontKey, w: number) => {
    const last = line[line.length - 1];
    if (last && last.font === font && Math.abs(last.x + measure(last.text, last.font, size) - x) < 0.01) last.text += text;
    else line.push({ text, font, size, x });
    x += w;
  };
  for (const w of words(runs)) {
    if (w === 'br') { flush(); continue; }
    const font = scaleFont ? scaleFont(w.font) : w.font;
    const width = measure(w.text, font, size);
    if (w.space) {
      // Indentation at the start of a source line is kept; a space that would start a wrapped line is dropped.
      if (x > 0 || lines.length === 0) push(w.text, font, width);
      continue;
    }
    if (x + width > maxWidth && x > 0) flush();
    if (width <= maxWidth) { push(w.text, font, width); continue; }
    // A single word wider than the line is cut into pieces.
    let piece = '';
    let pieceW = 0;
    for (const ch of Array.from(w.text)) {
      const cw = measure(ch, font, size);
      if (pieceW + cw > maxWidth && piece) {
        push(piece, font, pieceW);
        flush();
        piece = '';
        pieceW = 0;
      }
      piece += ch;
      pieceW += cw;
    }
    if (piece) push(piece, font, pieceW);
  }
  flush();
  return lines.length ? lines : [[]];
}

export function layout(blocks: readonly Block[], o: LayoutOptions): PPage[] {
  const pages: PPage[] = [{ lines: [] }];
  const left = o.margin;
  const textW = o.width - 2 * o.margin;
  const bottom = o.height - o.margin - (o.footer ? 8 : 0);
  let cursor = o.margin; // top of the next line
  let page = pages[0];

  const newPage = () => {
    if (pages.length >= MAX_PAGES) throw new LayoutError(`This would be more than ${MAX_PAGES} pages. Try less text.`);
    page = { lines: [] };
    pages.push(page);
    cursor = o.margin;
  };
  const room = (h: number) => cursor + h <= bottom + 0.01;
  const gap = (g: number) => { if (cursor > o.margin) cursor += g; };

  /** Places lines, breaking pages as needed. `decorate` adds backgrounds and bars. */
  const place = (lines: Seg[][], size: number, indent: number, decorate?: (l: PLine, h: number) => void) => {
    const h = size * LINE;
    for (const segs of lines) {
      if (!room(h)) newPage();
      const l: PLine = { y: cursor + size * 1.0, segs: segs.map((s) => ({ ...s, x: s.x + left + indent })) };
      decorate?.(l, h);
      page.lines.push(l);
      cursor += h;
    }
  };

  for (const b of blocks) {
    switch (b.kind) {
      case 'heading': {
        const size = o.size * (HEADING_SCALE[Math.min(b.level, 6)] ?? 1);
        const lines = wrap(b.runs, size, textW, o.measure, () => 'bold');
        gap(size * 0.7);
        if (!room(size * LINE * Math.min(lines.length, 2) + o.size * LINE)) newPage(); // keep with what follows
        place(lines, size, 0);
        cursor += size * 0.45;
        break;
      }
      case 'paragraph':
        place(wrap(b.runs, o.size, textW, o.measure), o.size, 0);
        cursor += o.size * 0.6;
        break;
      case 'item': {
        const markerW = b.marker ? o.measure(b.marker, 'regular', o.size) : 0;
        const indent = b.depth * 18 + Math.max(16, markerW + 7);
        const lines = wrap(b.runs, o.size, textW - indent, o.measure);
        if (b.marker) lines[0] = [{ text: b.marker, font: 'regular', size: o.size, x: -(markerW + 4) }, ...lines[0]];
        place(lines, o.size, indent);
        cursor += o.size * 0.25;
        break;
      }
      case 'quote': {
        const lines = wrap(b.runs, o.size, textW - 16, o.measure, (f) => (f === 'regular' ? 'italic' : f));
        place(lines, o.size, 16, (l, h) => (l.bar = { x: left + 4, top: l.y - o.size, h }));
        cursor += o.size * 0.6;
        break;
      }
      case 'code': {
        const size = o.size * 0.88;
        const lines = b.lines.flatMap((t) => wrap([{ text: t === '' ? ' ' : t, font: 'code' }], size, textW - 12, o.measure, undefined));
        place(lines.map((l) => l.map((s) => ({ ...s, x: s.x + 6 }))), size, 0, (l, h) => (l.bg = { x: left, w: textW, top: l.y - size, h }));
        cursor += o.size * 0.6;
        break;
      }
      case 'plain':
        for (const t of b.lines) place(wrap([{ text: t, font: b.font }], o.size, textW, o.measure), o.size, 0);
        break;
      case 'rule':
        gap(o.size * 0.4);
        if (!room(o.size)) newPage();
        page.lines.push({ y: cursor, segs: [], rule: { x: left, w: textW } });
        cursor += o.size * 0.8;
        break;
    }
  }
  return pages;
}
