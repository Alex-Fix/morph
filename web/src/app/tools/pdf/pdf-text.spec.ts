import { describe, expect, it } from 'vitest';
import { MAX_CANVAS_PIXELS, assemblePageText, formatDocumentText, hasAnyText, imageName, pageSeparator, renderScale, selectPages } from './pdf-text';

const item = (str: string, y: number, hasEOL = false, height = 12) => ({ str, transform: [1, 0, 0, 1, 10, y], height, hasEOL });

describe('assemblePageText', () => {
  it('breaks lines on hasEOL', () => {
    expect(assemblePageText([item('Hello', 700, true), item('World', 700)])).toBe('Hello\nWorld');
  });
  it('breaks lines when the baseline moves, and keeps same-line items together', () => {
    expect(assemblePageText([item('Hello ', 700), item('there', 700), item('Next', 680)])).toBe('Hello there\nNext');
  });
  it('ignores marked-content items and tiny baseline jitter', () => {
    expect(assemblePageText([{ type: 'beginMarkedContent' }, item('a', 700), item('b', 699)])).toBe('ab');
  });
  it('trims trailing spaces and collapses blank runs', () => {
    expect(assemblePageText([item('a  ', 700, true), item('\n\n\n', 650), item('b', 600)])).toBe('a\n\nb');
  });
  it('gives an empty string for no items', () => {
    expect(assemblePageText([])).toBe('');
  });
});

describe('document text', () => {
  it('adds page separators', () => {
    expect(pageSeparator(3)).toBe('--- Page 3 ---');
    expect(formatDocumentText([{ page: 1, text: 'a' }, { page: 2, text: '' }])).toBe('--- Page 1 ---\na\n\n--- Page 2 ---\n\n');
    expect(formatDocumentText([])).toBe('');
  });
  it('detects a missing text layer', () => {
    expect(hasAnyText([{ page: 1, text: '  ' }])).toBe(false);
    expect(hasAnyText([{ page: 1, text: ' x' }])).toBe(true);
  });
});

describe('selectPages', () => {
  it('takes all pages without ranges', () => expect(selectPages(null, 3)).toEqual({ pages: [1, 2, 3], truncated: false }));
  it('follows ranges in order without duplicates', () => expect(selectPages([{ from: 3, to: 4 }, { from: 1, to: 1 }, { from: 4, to: 4 }], 5).pages).toEqual([3, 4, 1]));
  it('clamps to the document', () => expect(selectPages([{ from: 2, to: 99 }, { from: 50, to: 60 }], 4).pages).toEqual([2, 3, 4]));
  it('caps the count', () => expect(selectPages(null, 500, 200)).toMatchObject({ truncated: true, pages: expect.any(Array) }));
  it('keeps exactly max pages', () => expect(selectPages(null, 200, 200)).toMatchObject({ truncated: false }));
});

describe('renderScale', () => {
  it('keeps the wanted scale for a normal page', () => expect(renderScale(612, 792, 2)).toBe(2));
  it('lowers it so the page stays under the pixel cap', () => {
    const s = renderScale(2000, 3000, 3);
    expect(s).toBeLessThan(3);
    expect(2000 * s * 3000 * s).toBeLessThanOrEqual(MAX_CANVAS_PIXELS * 1.0001);
  });
  it('limits very long pages by side', () => expect(renderScale(100, 20000, 2) * 20000).toBeLessThanOrEqual(16384.001));
  it('survives a bad size', () => expect(renderScale(0, 0, 2)).toBe(1));
});

describe('imageName', () => {
  it('numbers by page and never uses the input name', () => {
    expect(imageName(3, 'png')).toBe('page-3.png');
    expect(imageName(12, 'jpeg')).toBe('page-12.jpg');
  });
});
