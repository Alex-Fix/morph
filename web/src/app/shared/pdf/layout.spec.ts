import { describe, expect, it } from 'vitest';
import { Block, Cell, LayoutError, MAX_PAGES, Measure, layout, wrap } from './layout';

const measure: Measure = (t, f, s) => t.length * s * (f === 'code' ? 0.6 : 0.5);
const opts = { width: 200, height: 200, margin: 20, size: 10, measure };
const p = (text: string): Block => ({ kind: 'paragraph', runs: [{ text, font: 'regular' }] });
const textOf = (l: { text: string }[] | { segs: { text: string }[] }) => (Array.isArray(l) ? l : l.segs).map((s) => s.text).join('');

describe('wrap', () => {
  it('breaks lines at spaces without exceeding the width', () => {
    const lines = wrap([{ text: 'aaa bbb ccc ddd eee', font: 'regular' }], 10, 40, measure); // 8 chars per line
    expect(lines.map(textOf)).toEqual(['aaa bbb', 'ccc ddd', 'eee']);
    for (const l of lines) expect(textOf(l).length * 5).toBeLessThanOrEqual(40);
  });
  it('cuts words that are wider than the line', () => {
    const lines = wrap([{ text: 'x'.repeat(30), font: 'regular' }], 10, 50, measure);
    expect(lines.length).toBe(3);
    expect(lines.map(textOf).join('')).toBe('x'.repeat(30));
  });
  it('honours explicit line breaks and keeps styles', () => {
    const lines = wrap([{ text: 'a', font: 'bold' }, { text: ' b\nc', font: 'regular' }], 10, 100, measure);
    expect(lines.map(textOf)).toEqual(['a b', 'c']);
    expect(lines[0][0].font).toBe('bold');
  });
  it('keeps indentation at the start of a source line but not on wrapped lines', () => {
    expect(wrap([{ text: '    indented', font: 'regular' }], 10, 200, measure).map(textOf)).toEqual(['    indented']);
    expect(wrap([{ text: 'aaa bbb ccc', font: 'regular' }], 10, 40, measure).map(textOf)).toEqual(['aaa bbb', 'ccc']);
  });
  it('measures every word once, however long the line', () => {
    let measured = 0;
    const lines = wrap([{ text: 'ab '.repeat(5000), font: 'regular' }], 10, 1e9, (t, f, s) => { measured += t.length; return measure(t, f, s); });
    expect(lines).toHaveLength(1);
    expect(measured).toBeLessThan(2 * 15_000);
  });
  it('returns one empty line for empty text', () => {
    expect(wrap([{ text: '', font: 'regular' }], 10, 50, measure)).toEqual([[]]);
  });
});

describe('layout', () => {
  it('starts a new page when the text area is full', () => {
    const pages = layout(Array.from({ length: 40 }, () => p('line')), opts);
    expect(pages.length).toBeGreaterThan(1);
    for (const pg of pages) for (const l of pg.lines) expect(l.y).toBeLessThanOrEqual(opts.height - opts.margin);
  });
  it('keeps a heading together with the text after it', () => {
    const blocks: Block[] = [...Array.from({ length: 9 }, () => p('x')), { kind: 'heading', level: 1, runs: [{ text: 'Title', font: 'bold' }] }, p('after')];
    const pages = layout(blocks, opts);
    const withTitle = pages.find((pg) => pg.lines.some((l) => textOf(l) === 'Title'))!;
    expect(withTitle.lines.some((l) => textOf(l) === 'after')).toBe(true);
  });
  it('gives long list numbers room so they do not touch the text', () => {
    const [pg] = layout([{ kind: 'item', depth: 0, marker: '1000.', runs: [{ text: 'item', font: 'regular' }] }], opts);
    const [m, t] = pg.lines[0].segs;
    expect(m.x + measure(m.text, 'regular', 10)).toBeLessThan(t.x);
  });
  it('puts list markers to the left and indents the text', () => {
    const [pg] = layout([{ kind: 'item', depth: 1, marker: '-', runs: [{ text: 'item', font: 'regular' }] }], opts);
    const segs = pg.lines[0].segs;
    expect(segs[0].text).toBe('-');
    expect(segs[0].x).toBeLessThan(segs[1].x);
  });
  it('draws backgrounds for code, bars for quotes and lines for rules', () => {
    const [pg] = layout([{ kind: 'code', lines: ['a', ''] }, { kind: 'quote', runs: [{ text: 'q', font: 'regular' }] }, { kind: 'rule' }], opts);
    expect(pg.lines.filter((l) => l.bg)).toHaveLength(2);
    expect(pg.lines.some((l) => l.bar)).toBe(true);
    expect(pg.lines.some((l) => l.rule)).toBe(true);
  });
  it('keeps blank lines in plain text', () => {
    const [pg] = layout([{ kind: 'plain', lines: ['a', '', 'b'], font: 'regular' }], opts);
    expect(pg.lines).toHaveLength(3);
    expect(pg.lines[1].y - pg.lines[0].y).toBeCloseTo(pg.lines[2].y - pg.lines[1].y - 0, 5);
  });
  it('stops at the page limit', () => {
    expect(() => layout(Array.from({ length: MAX_PAGES * 20 }, () => p('line')), opts)).toThrow(LayoutError);
  });
});

describe('alignment and marks', () => {
  const one = (b: Block, width = 200) => layout([b], { ...opts, width })[0].lines;
  it('moves lines to the middle and to the right edge', () => {
    const at = (align: 'center' | 'right') => one({ kind: 'paragraph', align, runs: [{ text: 'aaaa', font: 'regular' }] })[0].segs[0].x;
    expect(at('center')).toBe(20 + (160 - 20) / 2);
    expect(at('right')).toBe(20 + 160 - 20);
  });
  it('stretches full lines to the right edge, but not the last line of a paragraph or before a line break', () => {
    const lines = one({ kind: 'paragraph', align: 'justify', runs: [{ text: 'aaaa bbbb cccc\ndddd eeee ffff', font: 'regular' }] }, 40 + 60);
    expect(lines.map((l) => l.segs.map((s) => s.text).join(''))).toEqual(['aaaa bbbb', 'cccc', 'dddd eeee', 'ffff']);
    const end = lines.map((l) => { const s = l.segs[l.segs.length - 1]; return s.x + s.text.length * 5; });
    expect(end).toEqual([80, 40, 80, 40]);
  });
  it('keeps marks apart and makes raised text smaller', () => {
    const segs = one({ kind: 'paragraph', runs: [{ text: 'x', font: 'regular' }, { text: '2', font: 'regular', script: 'super' }, { text: ' link', font: 'regular', link: 'https://a.example' }] })[0].segs;
    expect(segs.map((s) => [s.text, s.size, s.script, s.link])).toEqual([['x', 10, undefined, undefined], ['2', 6.5, 'super', undefined], [' link', 10, undefined, 'https://a.example']]);
    expect(segs[2].x).toBeCloseTo(20 + 5 + 3.25);
  });
  it('keeps a word of several styles together only when asked', () => {
    const runs = [{ text: 'aaaa bb', font: 'regular' as const }, { text: 'cc', font: 'bold' as const }, { text: '.', font: 'regular' as const }];
    expect(wrap(runs, 10, 40, measure).map(textOf)).toEqual(['aaaa bb', 'cc.']);
    expect(wrap(runs, 10, 40, measure, undefined, true).map(textOf)).toEqual(['aaaa', 'bbcc.']);
  });
});

describe('page breaks and pictures', () => {
  it('breaks where asked, without an empty first or last page', () => {
    const br: Block = { kind: 'pageBreak' };
    expect(layout([br, p('a'), br, br, p('b'), br], opts).map((x) => x.lines.length)).toEqual([1, 1]);
  });
  it('makes a wide or high picture fit and moves it to the next page when there is no room', () => {
    const pages = layout([p('a'), { kind: 'picture', id: 3, w: 320, h: 160, align: 'center' }, { kind: 'picture', id: 4, w: 100, h: 1600 }], opts);
    expect(pages[0].pictures).toEqual([{ id: 3, x: 20, top: 20 + 13.5 + 6, w: 160, h: 80 }]);
    expect(pages[1].pictures).toEqual([{ id: 4, x: 20, top: 20, w: 10, h: 160 }]);
  });
});

describe('tables', () => {
  const cell = (col: number, text: string, colSpan = 1, rowSpan = 1): Cell => ({ col, colSpan, rowSpan, blocks: text ? [p(text)] : [] });
  const table = (rows: Cell[][], cols = 2): Block => ({ kind: 'table', cols, rows });
  const words = (pages: ReturnType<typeof layout>) => pages.map((g) => g.lines.map((l) => l.segs.map((s) => s.text).join('')));

  it('fills the width, wraps inside cells and outlines every cell', () => {
    const [page] = layout([table([[cell(0, 'ab'), cell(1, 'word '.repeat(20).trim())]])], opts);
    expect(page.boxes).toHaveLength(2);
    const [a, b] = page.boxes!;
    expect(a.x).toBe(20);
    expect(b.x + b.w).toBeCloseTo(180);
    expect(a.h).toBe(b.h);
    expect(page.lines.length).toBeGreaterThan(3);
    for (const l of page.lines) for (const s of l.segs) expect(s.x + s.text.length * 5).toBeLessThanOrEqual(180);
  });
  it('gives cells over several columns and rows their whole area', () => {
    const [page] = layout([table([[cell(0, 'top', 2)], [cell(0, 'left', 1, 2), cell(1, 'r1')], [cell(1, 'r2')]])], opts);
    const [top, left, r1, r2] = page.boxes!;
    expect(top.w).toBeCloseTo(160);
    expect(left.h).toBeCloseTo(r1.h + r2.h);
    expect(r2.top).toBeCloseTo(r1.top + r1.h);
  });
  it('moves whole rows to the next page and loses no text', () => {
    const rows = Array.from({ length: 30 }, (_, i) => [cell(0, `row${i}`), cell(1, 'x')]);
    const pages = layout([p('before'), table(rows), p('after')], opts);
    expect(pages.length).toBeGreaterThan(3);
    expect(words(pages).flat().filter((t) => t !== 'x')).toEqual(['before', ...rows.map((_, i) => `row${i}`), 'after']);
    for (const g of pages) for (const b of g.boxes ?? []) expect(b.top + b.h).toBeLessThanOrEqual(180.02);
  });
  it('cuts a row that is higher than a page between two lines', () => {
    const long = Array.from({ length: 60 }, (_, i) => `w${String(i).padStart(9, '0')}`);
    const pages = layout([p('before'), table([[cell(0, 'a'), cell(1, long.join('\n'))]])], opts);
    expect(words(pages).flat().filter((t) => t.startsWith('w'))).toEqual(long);
    for (const g of pages) for (const l of g.lines) expect(l.y).toBeLessThanOrEqual(180);
  });
  it('cuts text in a cell over several rows where needed', () => {
    const lines = Array.from({ length: 24 }, (_, i) => `l${i}`);
    const rows = [[cell(0, lines.join('\n'), 1, 20), cell(1, 'r0')], ...Array.from({ length: 19 }, (_, i) => [cell(1, `r${i + 1}`)])];
    const all = words(layout([table(rows)], opts)).flat();
    expect(all.filter((t) => t.startsWith('l'))).toEqual(lines);
    expect(all.filter((t) => t.startsWith('r'))).toHaveLength(20);
  });
  it('lays out a table inside a table, and very many columns, without losing text', () => {
    const inner = table([[cell(0, 'in1'), cell(1, 'in2')]]);
    expect(words(layout([table([[{ col: 0, colSpan: 1, rowSpan: 1, blocks: [inner] }, cell(1, 'out')]])], opts)).flat()).toEqual(['in1', 'in2', 'out']);
    const many = layout([table([Array.from({ length: 80 }, (_, i) => cell(i, 'z'))], 80)], opts);
    expect(words(many).flat().join('')).toBe('z'.repeat(80));
  });
  it('stops at the page limit', () => {
    expect(() => layout([table(Array.from({ length: MAX_PAGES * 10 }, () => [cell(0, 'x')]), 1)], opts)).toThrow(LayoutError);
  });
});

describe('rows higher than a page', () => {
  const col = (at: number, blocks: Block[]): Cell => ({ col: at, colSpan: 1, rowSpan: 1, blocks });
  const text = (pages: ReturnType<typeof layout>) => pages.flatMap((g) => g.lines.map((l) => l.segs.map((s) => s.text).join('')));
  const inside = (pages: ReturnType<typeof layout>) => {
    for (const g of pages) {
      expect(g.lines.length + (g.pictures?.length ?? 0)).toBeGreaterThan(0); // no page with only empty boxes
      for (const x of g.pictures ?? []) expect(x.top + x.h).toBeLessThanOrEqual(180.02);
      for (const l of g.lines) expect(l.y).toBeLessThanOrEqual(180);
      for (const b of g.boxes ?? []) expect(b.top + b.h).toBeLessThanOrEqual(180.02);
    }
  };
  it('are cut in every column by itself, when the lines of the columns do not stand level', () => {
    const many = (n: string) => Array.from({ length: 40 }, (_, i) => p(`${n}${i}`));
    const heads: Block = { kind: 'heading', level: 3, runs: [{ text: 'h', font: 'regular' }] };
    const pages = layout([p('before'), { kind: 'table', cols: 3, rows: [[col(0, many('a')), col(1, [heads, ...many('b')]), col(2, [{ kind: 'picture', id: 1, w: 20, h: 7 }, ...many('c')])]] }, p('after')], opts);
    inside(pages);
    for (const n of ['a', 'b', 'c']) expect(text(pages).filter((t) => t.startsWith(n) && /\d/.test(t))).toEqual(Array.from({ length: 40 }, (_, i) => `${n}${i}`));
    expect(text(pages).at(-1)).toBe('after');
  });
  it('never cut a picture', () => {
    const pictures = Array.from({ length: 6 }, (_, i): Block => ({ kind: 'picture', id: i, w: 40, h: 70 }));
    const pages = layout([p('before'), { kind: 'table', cols: 2, rows: [[col(0, [p('x'), ...pictures]), col(1, pictures.map((b) => ({ ...b, h: 50 }) as Block))]] }], opts);
    inside(pages);
    expect(pages.flatMap((g) => g.pictures ?? [])).toHaveLength(12);
  });
  it('lose nothing with a table inside', () => {
    const inner: Block = { kind: 'table', cols: 2, rows: Array.from({ length: 20 }, (_, i) => [col(0, [p(`l${i}`)]), col(1, [p('r'), p(`r${i}`)])]) };
    const pages = layout([{ kind: 'table', cols: 2, rows: [[col(0, [inner]), col(1, Array.from({ length: 30 }, (_, i) => p(`o${i}`)))]] }], opts);
    inside(pages);
    expect(new Set(text(pages)).size).toBe(20 + 20 + 1 + 30);
  });
});

describe('a heading', () => {
  const heading: Block = { kind: 'heading', level: 3, runs: [{ text: 'Head', font: 'regular' }] };
  const before = [p('1'), p('2'), p('3')];
  const pageOf = (pages: ReturnType<typeof layout>) => pages.findIndex((g) => g.lines.some((l) => l.segs.some((s) => s.text === 'Head')));
  it('goes to the next page with the picture below it', () => {
    const pages = layout([...before, heading, { kind: 'picture', id: 1, w: 50, h: 100 }], opts);
    expect(pageOf(pages)).toBe(1);
    expect(pages[1].pictures).toHaveLength(1);
  });
  it('keeps even a picture as high as the page below it', () => {
    const pages = layout([...before, heading, { kind: 'picture', id: 1, w: 50, h: 1000 }], opts);
    expect(pages).toHaveLength(2);
    expect(pages[1].pictures![0].top + pages[1].pictures![0].h).toBeLessThanOrEqual(180.02);
  });
  it('goes to the next page with the first row of the table below it', () => {
    const row = [{ col: 0, colSpan: 1, rowSpan: 1, blocks: Array.from({ length: 5 }, (_, i) => p(`c${i}`)) }];
    const pages = layout([...before, heading, { kind: 'table', cols: 1, rows: [row] }], opts);
    expect(pageOf(pages)).toBe(1);
    expect(pages[1].boxes).toHaveLength(1);
  });
});
