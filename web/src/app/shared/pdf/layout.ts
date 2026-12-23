/**
 * Turns blocks of text, tables and pictures into things with a place on a page. Pure: text widths come from a measure function.
 * Shared by Text to PDF and Word to PDF. Text to PDF uses no tables, pictures, alignment or marks.
 */

export type FontKey = 'regular' | 'bold' | 'italic' | 'boldItalic' | 'code';
/** Marks on a piece of text that do not change which font it uses. */
export interface Marks { underline?: boolean; strike?: boolean; script?: 'super' | 'sub'; link?: string }
export interface Run extends Marks { text: string; font: FontKey }
export type Align = 'center' | 'right' | 'justify';
/** A table cell. `col` is the first column it covers. */
export interface Cell { col: number; colSpan: number; rowSpan: number; blocks: Block[] }

export type Block =
  | { kind: 'heading'; level: number; runs: Run[]; align?: Align }
  | { kind: 'paragraph'; runs: Run[]; align?: Align }
  | { kind: 'item'; depth: number; marker: string; runs: Run[]; align?: Align }
  | { kind: 'quote'; runs: Run[] }
  | { kind: 'code'; lines: string[] }
  | { kind: 'plain'; lines: string[]; font: FontKey }
  | { kind: 'rule' }
  | { kind: 'table'; cols: number; rows: Cell[][] }
  /** `id` is the caller's number for the picture; the size is in points and is made smaller when it does not fit. */
  | { kind: 'picture'; id: number; w: number; h: number; align?: Align }
  | { kind: 'pageBreak' };

export type Measure = (text: string, font: FontKey, size: number) => number;

export interface LayoutOptions {
  width: number;
  height: number;
  margin: number;
  size: number;
  measure: Measure;
  footer?: boolean;
  /** Keep a word together when it is made of pieces with different fonts ("**bold**."). */
  glue?: boolean;
}

export interface Seg extends Marks {
  text: string;
  font: FontKey;
  size: number;
  x: number;
  /** Set in justified lines: the width up to the next word, which is more than the text needs. */
  w?: number;
}
export interface PLine {
  /** Distance from the top of the page to the text baseline. */
  y: number;
  segs: Seg[];
  bg?: { x: number; w: number; top: number; h: number };
  bar?: { x: number; top: number; h: number };
  rule?: { x: number; w: number };
}
export interface Box { x: number; top: number; w: number; h: number }
export interface PPicture extends Box { id: number }
export interface PPage {
  lines: PLine[];
  /** Outlines of table cells. */
  boxes?: Box[];
  pictures?: PPicture[];
}

export const MAX_PAGES = 500;
export class LayoutError extends Error {}

const LINE = 1.35;
const HEADING_SCALE = [0, 1.8, 1.5, 1.25, 1.1, 1.05, 1];

/** Raised and lowered text: how much smaller, and how far from the baseline (in parts of the normal size; up is positive). */
const SCRIPT_SIZE = 0.65;
export const SCRIPT_RISE = { super: 0.35, sub: -0.15 } as const;

interface Word { text: string; font: FontKey; space: boolean; marks?: Marks }

const marked = (m: Marks) => !!(m.underline || m.strike || m.script || m.link);
const marksOf = (m: Marks): Marks => ({
  ...(m.underline ? { underline: true } : {}), ...(m.strike ? { strike: true } : {}), ...(m.script ? { script: m.script } : {}), ...(m.link ? { link: m.link } : {}),
});
const sameMarks = (a: Marks, b: Marks = {}) => !a.underline === !b.underline && !a.strike === !b.strike && a.script === b.script && a.link === b.link;
const sizeOf = (w: { marks?: Marks }, size: number) => (w.marks?.script ? size * SCRIPT_SIZE : size);

function words(runs: readonly Run[]): (Word | 'br')[] {
  const out: (Word | 'br')[] = [];
  for (const r of runs) {
    for (const part of r.text.split(/(\n|[ \t]+)/)) {
      if (part === '') continue;
      if (part === '\n') out.push('br');
      else out.push({ text: part, font: r.font, space: /^[ \t]+$/.test(part), ...(marked(r) ? { marks: marksOf(r) } : {}) });
    }
  }
  return out;
}

/** Greedy word wrap. Returns lines of segments (x relative to the left edge of the text area). */
export function wrap(runs: readonly Run[], size: number, maxWidth: number, measure: Measure, scaleFont?: (f: FontKey) => FontKey, glue = false): Seg[][] {
  const lines: Seg[][] = [];
  let line: Seg[] = [];
  let x = 0;
  const flush = () => {
    while (line.length) {
      const last = line[line.length - 1];
      last.text = last.text.trimEnd(); // not a regex: those take very long on long runs of spaces
      if (last.text === '') line.pop();
      else break;
    }
    lines.push(line);
    line = [];
    x = 0;
  };
  const push = (text: string, font: FontKey, w: number, sz: number, marks?: Marks) => {
    const last = line[line.length - 1];
    if (last && last.font === font && last.size === sz && sameMarks(last, marks) && Math.abs(last.x + measure(last.text, last.font, sz) - x) < 0.01) last.text += text;
    else line.push({ text, font, size: sz, x, ...marks });
    x += w;
  };
  const all = words(runs);
  const fontOf = (w: Word) => (scaleFont ? scaleFont(w.font) : w.font);
  const widthOf = (w: Word) => measure(w.text, fontOf(w), sizeOf(w, size));
  for (let i = 0; i < all.length; i++) {
    const w = all[i];
    if (w === 'br') { flush(); continue; }
    const font = fontOf(w);
    const sz = sizeOf(w, size);
    const width = widthOf(w);
    if (w.space) {
      // Indentation at the start of a source line is kept; a space that would start a wrapped line is dropped.
      if (x > 0 || lines.length === 0) push(w.text, font, width, sz, w.marks);
      continue;
    }
    if (glue && x > 0) {
      const before = all[i - 1];
      if (before === 'br' || before === undefined || before.space) {
        let whole = width;
        for (let j = i + 1; j < all.length; j++) {
          const next = all[j];
          if (next === 'br' || next.space) break;
          whole += widthOf(next);
        }
        if (x + whole > maxWidth && whole <= maxWidth) flush();
      }
    }
    if (x + width > maxWidth && x > 0) flush();
    if (width <= maxWidth) { push(w.text, font, width, sz, w.marks); continue; }
    // A single word wider than the line is cut into pieces.
    let piece = '';
    let pieceW = 0;
    for (const ch of Array.from(w.text)) {
      const cw = measure(ch, font, sz);
      if (pieceW + cw > maxWidth && piece) {
        push(piece, font, pieceW, sz, w.marks);
        flush();
        piece = '';
        pieceW = 0;
      }
      piece += ch;
      pieceW += cw;
    }
    if (piece) push(piece, font, pieceW, sz, w.marks);
  }
  flush();
  return lines.length ? lines : [[]];
}

/** Spreads the spare room of a full line over its spaces. */
function justify(line: Seg[], spare: number, measure: Measure): Seg[] {
  const words: Seg[] = [];
  let lead = true; // spaces at the start of a line are indentation and stay as they are
  for (const s of line) {
    let x = s.x;
    for (const text of s.text.match(/^ +|[^ ]+ *| +/g) ?? []) {
      const { w: _, ...rest } = s;
      words.push({ ...rest, text, x });
      x += measure(text, s.font, s.size);
    }
  }
  let gaps = 0;
  for (const [i, s] of words.entries()) {
    if (s.text.trim()) lead = false;
    if (!lead && s.text.endsWith(' ') && i < words.length - 1) gaps++;
  }
  if (gaps === 0) return line;
  const extra = spare / gaps;
  let shift = 0;
  lead = true;
  return words.map((s, i) => {
    if (s.text.trim()) lead = false;
    const out: Seg = { ...s, x: s.x + shift };
    if (!lead && s.text.endsWith(' ') && i < words.length - 1) {
      shift += extra;
      out.w = measure(s.text, s.font, s.size) + extra;
    }
    return out;
  });
}

/** `wrap`, then the lines moved to where the paragraph's alignment wants them. */
function aligned(runs: readonly Run[], size: number, width: number, o: LayoutOptions, align?: Align, scaleFont?: (f: FontKey) => FontKey): Seg[][] {
  if (!align) return wrap(runs, size, width, o.measure, scaleFont, o.glue);
  // Line by line of the source, so the last line before a line break is not stretched.
  const hard: Run[][] = [[]];
  for (const r of runs) r.text.split('\n').forEach((text, i) => { if (i > 0) hard.push([]); hard[hard.length - 1].push({ ...r, text }); });
  return hard.flatMap((part) => {
    const lines = wrap(part, size, width, o.measure, scaleFont, o.glue);
    return lines.map((line, i) => {
      const last = line[line.length - 1];
      const spare = last ? width - last.x - o.measure(last.text, last.font, last.size) : 0;
      if (spare <= 0) return line;
      if (align === 'justify') return i < lines.length - 1 ? justify(line, spare, o.measure) : line;
      return line.map((s) => ({ ...s, x: s.x + (align === 'center' ? spare / 2 : spare) }));
    });
  });
}

/** Something at a place in a column that has no page breaks yet. Boxes may be cut by a page break, the rest may not. */
type Item = { top: number; h: number } & ({ line: PLine } | { picture: PPicture } | { box: Box });

function moved(it: Item, dx: number, dy: number): Item {
  const at = <T extends { x: number; top: number }>(b: T): T => ({ ...b, x: b.x + dx, top: b.top + dy });
  const top = it.top + dy;
  if ('picture' in it) return { ...it, top, picture: at(it.picture) };
  if ('box' in it) return { ...it, top, box: at(it.box) };
  const l = it.line;
  return {
    top, h: it.h,
    line: { y: l.y + dy, segs: l.segs.map((s) => ({ ...s, x: s.x + dx })), ...(l.bg ? { bg: at(l.bg) } : {}), ...(l.bar ? { bar: at(l.bar) } : {}), ...(l.rule ? { rule: { ...l.rule, x: l.rule.x + dx } } : {}) },
  };
}

const CELL_PAD = 4;
const EPS = 0.01;

/** The narrowest and the most comfortable width of some blocks. */
function extent(blocks: readonly Block[], o: LayoutOptions, full: number): { min: number; max: number } {
  let min = 0;
  let max = 0;
  const text = (runs: readonly Run[], indent = 0, size = o.size) => {
    let line = indent;
    let word = indent;
    for (const w of words(runs)) {
      if (w === 'br') { line = word = indent; continue; }
      const width = o.measure(w.text, w.font, sizeOf(w, size));
      line += width;
      word = w.space ? indent : word + width;
      min = Math.max(min, word);
      max = Math.max(max, line);
    }
  };
  for (const b of blocks) {
    if (b.kind === 'item') text(b.runs, b.depth * 18 + 24);
    else if (b.kind === 'heading') text(b.runs.map((r) => ({ ...r, font: 'bold' as const })), 0, o.size * (HEADING_SCALE[Math.min(b.level, 6)] ?? 1));
    else if (b.kind === 'paragraph' || b.kind === 'quote') text(b.runs);
    else if (b.kind === 'picture') { min = Math.max(min, Math.min(b.w, 60)); max = Math.max(max, b.w); }
    else if (b.kind === 'table') { min = Math.max(min, Math.min(full, b.cols * 24)); max = full; }
  }
  return { min, max };
}

/** Column widths that fill `full`: every column gets its longest word if that is possible, and the rest goes to the long texts. */
export function columnWidths(rows: readonly (readonly Cell[])[], cols: number, full: number, o: LayoutOptions): number[] {
  const min = Array.from({ length: cols }, () => 2 * CELL_PAD);
  const max = Array.from({ length: cols }, () => 2 * CELL_PAD);
  const wide: { cell: Cell; min: number; max: number }[] = [];
  for (const row of rows) for (const cell of row) {
    const e = extent(cell.blocks, o, full);
    e.min += 2 * CELL_PAD + 0.5;
    e.max += 2 * CELL_PAD + 0.5;
    if (cell.colSpan > 1) wide.push({ cell, ...e });
    else {
      min[cell.col] = Math.max(min[cell.col], e.min);
      max[cell.col] = Math.max(max[cell.col], e.max);
    }
  }
  const sum = (a: readonly number[], from = 0, to = a.length) => { let n = 0; for (let i = from; i < to; i++) n += a[i]; return n; };
  for (const w of wide) for (const [list, need] of [[min, w.min], [max, w.max]] as const) {
    const lack = (need - sum(list, w.cell.col, w.cell.col + w.cell.colSpan)) / w.cell.colSpan;
    if (lack > 0) for (let i = w.cell.col; i < w.cell.col + w.cell.colSpan; i++) list[i] += lack;
  }
  for (let i = 0; i < cols; i++) max[i] = Math.max(max[i], min[i]);
  const minSum = sum(min);
  const maxSum = sum(max);
  if (maxSum <= full) return max.map((m) => (m / maxSum) * full);
  if (minSum <= full) return min.map((m, i) => m + ((max[i] - m) / (maxSum - minSum)) * (full - minSum));
  // Not even the longest words fit: narrow columns keep their width, the others share what is left.
  const fair = min.map((m) => Math.min(m, full / cols));
  const rest = full - sum(fair);
  return fair.map((f, i) => f + ((min[i] - f) / (minSum - sum(fair))) * rest);
}

export function layout(blocks: readonly Block[], o: LayoutOptions): PPage[] {
  const pages: PPage[] = [{ lines: [] }];
  run(blocks, o, { pages, pictureH: o.height - 2 * o.margin - (o.footer ? 8 : 0) });
  const last = pages[pages.length - 1];
  if (pages.length > 1 && isBlank(last)) pages.pop();
  return pages;
}

const isBlank = (p: PPage) => p.lines.length === 0 && !p.boxes && !p.pictures;

/** Places blocks on `pages`, or into `items` for a table cell (one endless column; the table is cut into pages afterwards). Returns the height used. */
function run(blocks: readonly Block[], o: LayoutOptions, to: { pages: PPage[]; pictureH: number } | { items: Item[]; pictureH: number }): number {
  const cell = 'items' in to;
  const pages = cell ? [{ lines: [] }] as PPage[] : to.pages;
  const left = o.margin;
  const textW = o.width - 2 * o.margin;
  const bottom = cell ? Infinity : o.height - o.margin - (o.footer ? 8 : 0);
  let cursor = o.margin; // top of the next line
  let page = pages[0];
  let ready: { block: TableBlock; table: Table } | undefined; // measured ahead for the heading above it

  const newPage = () => {
    if (pages.length >= MAX_PAGES) throw new LayoutError(`This would be more than ${MAX_PAGES} pages. Try less text.`);
    page = { lines: [] };
    pages.push(page);
    cursor = o.margin;
  };
  const room = (h: number) => cursor + h <= bottom + 0.01;
  const gap = (g: number) => { if (cursor > o.margin) cursor += g; };

  const put = (it: Item) => {
    if (cell) to.items.push(it);
    else if ('line' in it) page.lines.push(it.line);
    else if ('box' in it) (page.boxes ??= []).push(it.box);
    else (page.pictures ??= []).push(it.picture);
  };

  /** Places lines, breaking pages as needed. `decorate` adds backgrounds and bars. */
  const place = (lines: Seg[][], size: number, indent: number, decorate?: (l: PLine, h: number) => void) => {
    const h = size * LINE;
    for (const segs of lines) {
      if (!room(h)) newPage();
      const l: PLine = { y: cursor + size * 1.0, segs: segs.map((s) => ({ ...s, x: s.x + left + indent })) };
      decorate?.(l, h);
      put({ line: l, top: cursor, h });
      cursor += h;
    }
  };

  for (const [at, b] of blocks.entries()) {
    switch (b.kind) {
      case 'heading': {
        const size = o.size * (HEADING_SCALE[Math.min(b.level, 6)] ?? 1);
        const lines = aligned(b.runs, size, textW, o, b.align, () => 'bold');
        gap(size * 0.7);
        const next = blocks[at + 1];
        if (next?.kind === 'picture' || next?.kind === 'table') {
          const own = lines.length * size * LINE + size * 0.45;
          const follows = next.kind === 'picture' ? pictureSize(next).h : tableOf(next).tops[1];
          if (!room(own + Math.min(follows, to.pictureH - own))) newPage();
        } else if (!room(size * LINE * Math.min(lines.length, 2) + o.size * LINE)) newPage(); // keep with what follows
        place(lines, size, 0);
        cursor += size * 0.45;
        break;
      }
      case 'paragraph':
        place(aligned(b.runs, o.size, textW, o, b.align), o.size, 0);
        cursor += o.size * 0.6;
        break;
      case 'item': {
        const markerW = b.marker ? o.measure(b.marker, 'regular', o.size) : 0;
        const wanted = b.depth * 18 + Math.max(16, markerW + 7);
        const indent = cell ? Math.min(wanted, Math.max(markerW + 7, textW / 2)) : wanted; // a narrow cell keeps room for the text
        const lines = aligned(b.runs, o.size, textW - indent, o, b.align);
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
        put({ line: { y: cursor, segs: [], rule: { x: left, w: textW } }, top: cursor, h: 1 });
        cursor += o.size * 0.8;
        break;
      case 'pageBreak':
        if (!cell && !isBlank(page)) newPage();
        break;
      case 'picture': {
        let { w, h } = pictureSize(b);
        const space = bottom - cursor;
        if (!room(h) && blocks[at - 1]?.kind === 'heading' && space > to.pictureH / 2) { w *= space / h; h = space; } // a bit smaller, so it stays under its heading
        if (!room(h)) newPage();
        const spare = textW - w;
        put({ picture: { id: b.id, x: left + (b.align === 'center' ? spare / 2 : b.align === 'right' ? spare : 0), top: cursor, w, h }, top: cursor, h });
        cursor += h + o.size * 0.5;
        break;
      }
      case 'table':
        placeTable(b);
        cursor += o.size * 0.7;
        break;
    }
  }
  return cursor;

  function pictureSize(b: { w: number; h: number }): { w: number; h: number } {
    const scale = Math.min(1, textW / b.w, to.pictureH / b.h);
    return { w: b.w * scale, h: b.h * scale };
  }

  function tableOf(b: TableBlock): Table {
    if (ready?.block !== b) ready = { block: b, table: tableCells(b, textW, o, to.pictureH - 2 * CELL_PAD) };
    return ready.table;
  }

  function placeTable(b: TableBlock) {
    const { cells, tops } = tableOf(b);
    ready = undefined;
    const rows = tops.length - 1;
    const bottomOf = (c: TableCell) => tops[c.r + c.rowSpan];
    if (cell) {
      for (const c of cells) {
        put({ top: cursor + tops[c.r], h: bottomOf(c) - tops[c.r], box: { x: left + c.x, top: cursor + tops[c.r], w: c.w, h: bottomOf(c) - tops[c.r] } });
        for (const it of c.items) put(moved(it, left + c.x + CELL_PAD, cursor + tops[c.r]));
      }
      cursor += tops[rows];
      return;
    }
    const pageH = bottom - o.margin;
    let from = 0;
    let row = 0; // the last row that starts on this page
    while (from < tops[rows] - EPS) {
      let end = from + bottom - cursor;
      if (end < tops[rows] - EPS) {
        // Between two rows if the next row fits on a page of its own, else inside the row.
        while (tops[row + 1] <= end + EPS) row++;
        if (tops[row + 1] - tops[row] <= pageH || nothingFits(row, end)) end = Math.max(from, tops[row]);
        if (end <= from + EPS) {
          if (cursor > o.margin) { newPage(); continue; }
          end = from + pageH;
        }
        // Every cell breaks where its own text allows it: what would be cut moves to the next page, and the row gets that much taller.
        const grow = new Map<number, number>();
        for (const c of cells) {
          if (tops[c.r] >= end - EPS || bottomOf(c) <= end + EPS) continue;
          const cut = end - tops[c.r];
          let first = Infinity;
          for (const it of c.items) {
            const stuck = cursor <= o.margin && tops[c.r] + it.top <= from + CELL_PAD + EPS; // taller than a page: it would never fit
            if (!('box' in it) && !stuck && it.top < cut - EPS && it.top + it.h > cut + EPS) first = Math.min(first, it.top);
          }
          if (first === Infinity) continue;
          const by = cut + CELL_PAD - first;
          let h = 0;
          c.items = c.items.map((it) => {
            const out = it.top >= first - EPS ? moved(it, 0, by) : 'box' in it && it.top + it.h > cut ? { ...it, h: it.h + by, box: { ...it.box, h: it.box.h + by } } : it;
            h = Math.max(h, out.top + out.h);
            return out;
          });
          const lack = h + CELL_PAD - (bottomOf(c) - tops[c.r]);
          const at = c.r + c.rowSpan;
          if (lack > 0) grow.set(at, Math.max(grow.get(at) ?? 0, lack));
        }
        for (const [at, by] of grow) for (let i = at; i <= rows; i++) tops[i] += by;
      } else end = tops[rows];
      for (const c of cells) { // cell by cell, so copied text and screen readers get one cell after the other
        const top = Math.max(tops[c.r], from);
        const h = Math.min(bottomOf(c), end) - top;
        if (h <= EPS) continue;
        const dy = cursor - from;
        put({ top: top + dy, h, box: { x: left + c.x, top: top + dy, w: c.w, h } });
        for (const it of c.items) {
          const at = tops[c.r] + it.top;
          if (at >= end - EPS) continue;
          if ('box' in it) {
            const t = Math.max(at, from);
            const inner = Math.min(at + it.h, end) - t;
            if (inner > EPS) put({ top: t + dy, h: inner, box: { ...it.box, x: it.box.x + left + c.x + CELL_PAD, top: t + dy, h: inner } });
          } else if (at >= from - EPS) put(moved(it, left + c.x + CELL_PAD, tops[c.r] + dy));
        }
      }
      cursor += end - from;
      from = end;
      if (from < tops[rows] - EPS) newPage();
    }

    /** Whether a row that starts on this page would only leave empty boxes here. */
    function nothingFits(r: number, end: number): boolean {
      if (tops[r] <= from + EPS && cursor <= o.margin) return false;
      const own = cells.filter((c) => c.r === r && c.items.length > 0);
      return tops[r] >= from - EPS && own.length > 0 && !own.some((c) => c.items.some((it) => !('box' in it) && tops[r] + it.top + it.h <= end + EPS));
    }
  }
}

type TableBlock = Extract<Block, { kind: 'table' }>;
/** `items` are placed from the top of the cell and from its text edge. */
interface TableCell { r: number; rowSpan: number; x: number; w: number; items: Item[] }
/** A table before it is cut into pages. `tops` says where each row starts, and where the last one ends. */
interface Table { cells: TableCell[]; tops: number[] }

function tableCells(b: TableBlock, full: number, o: LayoutOptions, pictureH: number): Table {
  const widths = columnWidths(b.rows, b.cols, full, o);
  const xs = [0];
  for (const w of widths) xs.push(xs[xs.length - 1] + w);
  const heights = b.rows.map(() => o.size * LINE + 2 * CELL_PAD);
  const cells = b.rows.flatMap((row, r) => row.map((cell) => {
    const w = xs[cell.col + cell.colSpan] - xs[cell.col];
    const inner: Item[] = [];
    run(cell.blocks, { ...o, margin: 0, width: Math.max(w - 2 * CELL_PAD, 4), height: Infinity, footer: false }, { items: inner, pictureH });
    const items = inner.map((it) => moved(it, 0, CELL_PAD));
    let h = CELL_PAD;
    for (const it of items) h = Math.max(h, it.top + it.h);
    h += CELL_PAD;
    const rowSpan = Math.min(cell.rowSpan, b.rows.length - r);
    if (rowSpan === 1) heights[r] = Math.max(heights[r], h);
    return { r, rowSpan, x: xs[cell.col], w, h, items };
  }));
  for (const c of cells) if (c.rowSpan > 1) {
    let have = 0;
    for (let i = c.r; i < c.r + c.rowSpan; i++) have += heights[i];
    if (c.h > have) heights[c.r + c.rowSpan - 1] += c.h - have;
  }
  const tops = [0];
  for (const h of heights) tops.push(tops[tops.length - 1] + h);
  return { cells, tops };
}
