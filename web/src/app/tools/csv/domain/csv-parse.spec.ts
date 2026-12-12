import { describe, expect, it } from 'vitest';
import { detectDelimiter, parseCsv } from './csv-parse';

describe('parseCsv', () => {
  it('parses headers and rows', () => {
    const r = parseCsv({ text: 'a,b\n1,2\n3,4\n' });
    expect(r.headers).toEqual(['a', 'b']);
    expect(r.rows).toEqual([['1', '2'], ['3', '4']]);
  });
  it('handles quotes, escaped quotes, embedded commas and newlines', () => {
    const r = parseCsv({ text: 'a,b\n"x, y","he said ""hi""\nbye"\n' });
    expect(r.rows[0]).toEqual(['x, y', 'he said "hi"\nbye']);
  });
  it('handles CRLF and a BOM', () => {
    const r = parseCsv({ text: '﻿a,b\r\n1,2\r\n' });
    expect(r.headers).toEqual(['a', 'b']);
    expect(r.rows).toEqual([['1', '2']]);
  });
  it('keeps empty fields and a last row without a newline', () => {
    expect(parseCsv({ text: 'a,b,c\n1,,3' }).rows).toEqual([['1', '', '3']]);
  });
  it('detects semicolon and tab delimiters', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\n1\t2')).toBe('\t');
    expect(detectDelimiter('"a,b";c\n1;2')).toBe(';');
  });
  it('rejects empty files and unclosed quotes', () => {
    expect(() => parseCsv({ text: '  \n' })).toThrowError(/empty/);
    expect(() => parseCsv({ text: 'a,b\n"oops,1\n' })).toThrowError(/never closed/);
  });
});
