import { describe, expect, it } from 'vitest';
import { Block, LayoutError, MAX_PAGES, Measure, layout, wrap } from './layout';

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
