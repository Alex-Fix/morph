import { describe, expect, it } from 'vitest';
import { blocksFrom, inline, markdownBlocks } from './markdown-blocks';
import { makePdf } from './render-pdf';
import { cleanText } from '../../shared/pdf/clean-text';
import { Lexer } from 'marked';

const blocks = (md: string) => blocksFrom(Lexer.lex(md, { gfm: true }));

describe('markdown to blocks', () => {
  it('reads headings, paragraphs with styles and decodes entities', () => {
    const b = blocks('# Title\n\nA **bold** and *it* and `code` & a > b "q".\n');
    expect(b[0]).toMatchObject({ kind: 'heading', level: 1 });
    const runs = (b[1] as { runs: { text: string; font: string }[] }).runs;
    expect(runs.find((r) => r.text === 'bold')?.font).toBe('bold');
    expect(runs.find((r) => r.text === 'it')?.font).toBe('italic');
    expect(runs.find((r) => r.text === 'code')?.font).toBe('code');
    expect(runs.map((r) => r.text).join('')).toContain('& a > b "q".');
  });
  it('reads lists, tasks, nesting, quotes, code, rules and tables', () => {
    const b = blocks('- a\n  - b\n- [x] c\n\n1. one\n2. two\n\n> quote\n\n```\ncode\n```\n\n---\n\n| h1 | h2 |\n|----|----|\n| x | y |\n');
    const kinds = b.map((x) => x.kind);
    expect(kinds).toEqual(['item', 'item', 'item', 'item', 'item', 'quote', 'code', 'rule', 'code']);
    expect(b.filter((x) => x.kind === 'item').map((x) => (x as { marker: string }).marker)).toEqual(['•', '•', '[x]', '1.', '2.']);
    expect((b[1] as { depth: number }).depth).toBe(1);
    expect((b[8] as { lines: string[] }).lines[0]).toBe('h1 | h2');
  });
  it('shows link targets and image text, and drops raw html tags', () => {
    const r = inline(Lexer.lexInline('[site](https://example.com) ![pic](x.png)'));
    expect(r.map((x) => x.text).join('')).toBe('site (https://example.com) [image: pic]');
    expect(blocks('<div>hello <b>there</b></div>\n')[0]).toMatchObject({ kind: 'paragraph' });
  });
  it('shows code literally and decodes entities only in prose', () => {
    const b = blocks('```\n&amp; <a>\n```\n\nuse `a &lt; b` &copy; &#169; &amp;lt; &#x41;\n');
    expect((b[0] as { lines: string[] }).lines[0]).toBe('&amp; <a>');
    const text = (b[1] as { runs: { text: string }[] }).runs.map((r) => r.text).join('');
    expect(text).toContain('a &lt; b');
    expect(text).toContain('© © &lt; A');
  });
  it('fits wide tables on the page and marks cut cells', () => {
    const wide = '| a | b | c |\n|--|--|--|\n| ' + 'x'.repeat(60) + ' | y | z |\n';
    const lines = (blocks(wide)[0] as { lines: string[] }).lines;
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(80);
    expect(lines[2]).toContain('…');
  });
  it('turns absurd nesting into a clear error', async () => {
    await expect(markdownBlocks('>'.repeat(20000) + ' x')).rejects.toThrow(/nested/);
  });
});

describe('cleanText', () => {
  const ascii = (cp: number) => cp < 0x80;
  it('replaces characters the font cannot draw and reports them', () => {
    const r = cleanText('héllo 日本 😀\tz', ascii);
    expect(r.text).toBe('h?llo ?? ?    z');
    expect(r.replaced).toBe(4);
    expect(r.examples).toEqual(['é', '日', '本', '😀']);
  });
  it('turns odd spaces into spaces and drops invisible characters', () => {
    expect(cleanText('a\u00a0b\u200bc\u0000d\r\ne', ascii).text).toBe('a bcd\ne');
    expect(cleanText('co\u00adop', () => true).text).toBe('coop'); // soft hyphen
    expect(cleanText('e\u0301', (cp) => cp === 0xe9 || cp < 0x80).text).toBe('é'); // composed first
  });
});

describe('makePdf', () => {
  const base = { source: 'markdown' as const, family: 'sans' as const, size: 11, page: 'a4' as const, pageNumbers: true };
  it('produces a PDF with the right page count', async () => {
    const r = await makePdf('# Hello\n\nWorld **bold**.\n\n- a\n- b\n\n```\ncode\n```\n', base);
    expect(new TextDecoder().decode(r.bytes.slice(0, 5))).toBe('%PDF-');
    expect(r.pages).toBe(1);
    expect(r.replaced).toBe(0);
    const long = await makePdf(Array.from({ length: 300 }, (_, i) => `Line ${i} of text`).join('\n\n'), base);
    expect(long.pages).toBeGreaterThan(3);
  });
  it('reports characters it cannot draw instead of failing', async () => {
    const r = await makePdf('Привет 日本 café “quotes” €5', { ...base, source: 'text', family: 'serif' });
    expect(r.replaced).toBeGreaterThanOrEqual(8);
    expect(r.examples).toContain('П');
    expect(r.examples).not.toContain('é');
    expect(r.examples).not.toContain('€');
  });
  it('rejects input that has nothing to print', async () => {
    await expect(makePdf('<!-- only a comment -->', base)).rejects.toThrow(/nothing/i);
  });
  it('rejects empty and huge input', async () => {
    await expect(makePdf('  ', base)).rejects.toThrow();
    await expect(makePdf('x'.repeat(500_001), base)).rejects.toThrow(/too long/);
  });
});
