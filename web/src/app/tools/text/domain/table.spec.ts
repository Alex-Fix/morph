import { describe, expect, it } from 'vitest';
import { detectDelimiter, formatTable, parseTable, TableError, toAscii, toHtml, toMarkdown } from './table';

describe('table builder', () => {
  it('detects the delimiter', () => {
    expect(detectDelimiter('a\tb\nc\td')).toBe('\t');
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a,b\n1,2')).toBe(',');
    expect(detectDelimiter('hello')).toBe(',');
  });
  it('parses quotes, embedded commas and newlines, and pads short rows', () => {
    expect(parseTable('a,b\n"x, y","say ""hi"""\nz')).toEqual([['a', 'b'], ['x, y', 'say "hi"'], ['z', '']]);
    expect(parseTable('a,"line1\nline2"')).toEqual([['a', 'line1\nline2']]);
    expect(parseTable('a,b\r\n1,2\r\n')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('rejects unclosed quotes and oversized input', () => {
    expect(() => parseTable('a,"b')).toThrow(TableError);
    expect(() => parseTable('x\n'.repeat(2001))).toThrow(/Too many rows/);
    expect(() => parseTable(Array(51).fill('a').join(','))).toThrow(/Too many columns/);
  });
  it('makes a Markdown table with alignment and escaped pipes', () => {
    const rows = parseTable('name,qty\napple,3\npi|pe,10');
    expect(toMarkdown(rows, true, 'left')).toBe('| name   | qty |\n| :----- | :-- |\n| apple  | 3   |\n| pi\\|pe | 10  |');
    expect(toMarkdown(rows, true, 'right').split('\n')[1]).toBe('| -----: | --: |');
    expect(toMarkdown(rows, true, 'center').split('\n')[1]).toBe('| :----: | :-: |');
  });
  it('makes a Markdown table without a header row', () => {
    expect(toMarkdown([['a', 'b']], false, 'left').split('\n')[0]).toBe('|     |     |');
  });
  it('draws an ASCII box', () => {
    expect(toAscii([['a', 'bb'], ['ccc', 'd']], true, 'left')).toBe('+-----+----+\n| a   | bb |\n+-----+----+\n| ccc | d  |\n+-----+----+');
    expect(toAscii([['a']], false, 'left')).toBe('+---+\n| a |\n+---+');
  });
  it('escapes HTML', () => {
    expect(toHtml([['<b>', 'a&b'], ['"x"', '1']], true)).toBe('<table>\n  <thead>\n    <tr><th>&lt;b&gt;</th><th>a&amp;b</th></tr>\n  </thead>\n  <tbody>\n    <tr><td>&quot;x&quot;</td><td>1</td></tr>\n  </tbody>\n</table>');
  });
  it('escapes backslashes, HTML and backticks in Markdown', () => {
    const md = toMarkdown([['h'], ['a\\|b'], ['<b>x</b> & `c`'], ['end\\']], true, 'left');
    expect(md).toContain('a\\\\\\|b');
    expect(md).toContain('&lt;b&gt;x&lt;/b&gt; &amp; \\`c\\`');
    expect(md).toContain('end\\\\');
  });
  it('aligns wide characters in plain text', () => {
    const t = toAscii([['日本', 'x'], ['ab', 'y']], false, 'left').split('\n');
    expect(t[1]).toBe('| 日本 | x |');
    expect(t[2]).toBe('| ab   | y |');
  });
  it('ignores delimiters inside quotes when guessing', () => {
    expect(detectDelimiter('a;"b;c";d\n1;2;3')).toBe(';');
  });
  it('handles empty input', () => {
    expect(formatTable([], 'markdown', true, 'left')).toBe('');
  });
});
