import { beforeAll, describe, expect, it, vi } from 'vitest';
import { blocksFrom, inline, markdownBlocks } from './markdown-blocks';
import { PDFDocument, PDFName } from 'pdf-lib';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { PdfJob, makePdf } from './render-pdf';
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
  // The tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
  type Fs = { readFileSync(p: string): Uint8Array };
  let fs: Fs;
  beforeAll(async () => { const name = 'node:fs'; fs = (await import(/* @vite-ignore */ name)) as Fs; });

  const loadFont = vi.fn(async (url: string) => new Uint8Array(fs.readFileSync(url)));
  const offline = async () => { throw new ToolError('The fonts for the PDF could not be loaded.', 'assets'); };
  const make = (text: string, o: Partial<PdfJob> = {}, load: (url: string) => Promise<Uint8Array> = loadFont) =>
    makePdf({ text, source: 'markdown', family: 'sans', size: 11, page: 'a4', pageNumbers: false, fontsUrl: 'public/fonts/liberation-2.1.5/', ...o }, { loadFont: load });
  const files = () => loadFont.mock.calls.map(([u]) => u.split('/').pop()).sort();

  /** The lines of text pdf.js finds in the PDF. */
  async function read(bytes: Uint8Array): Promise<string[]> {
    const { getDocument } = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as { getDocument(o: object): { promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: { str: string; hasEOL: boolean }[] }> }> }>; destroy(): Promise<void> } };
    const task = getDocument({ data: bytes.slice(), verbosity: 0 });
    const pdf = await task.promise;
    let out = '';
    for (let i = 1; i <= pdf.numPages; i++) out += (await (await pdf.getPage(i)).getTextContent()).items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join('') + '\n';
    await task.destroy();
    return out.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  }
  async function fontNames(bytes: Uint8Array): Promise<string[]> {
    const names = (await PDFDocument.load(bytes)).context.enumerateIndirectObjects().map(([, o]) => (o as { get?(k: PDFName): unknown }).get?.(PDFName.of('BaseFont'))).filter(Boolean).map(String);
    return [...new Set(names)];
  }

  const SAMPLES = {
    en: 'The quick brown fox jumps over “the” lazy dog – don’t… office fluff', pl: 'Zażółć gęślą jaźń ZAŻÓŁĆ GĘŚLĄ JAŹŃ', uk: 'Щастя єднає їжака ґречно ЄІЇҐ № 7, 100 ₴', de: 'Größe Übung Äpfel ẞ 5 € „Zitat“',
    es: '¿Qué? ¡Año, señal, pingüino! ÁÉÍÓÚÑ', fr: 'Cœur, œuvre, façade, île, Noël « guillemets » Ÿ', pt: 'Ação, coração, não, você, à toa', it: 'Perché, città, più, lunedì, virtù', tr: 'Pijamalı hasta yağız şoföre güvendi İIıi ŞĞÜÖÇ',
  };
  const all = Object.values(SAMPLES);

  it.each(['sans', 'serif', 'mono'] as const)('gives back the letters of all nine languages in every style (%s)', async (family) => {
    const styles = ['', '**', '*', '***'];
    const r = await make(styles.flatMap((s) => all.map((t) => s + t + s)).join('\n\n') + '\n\n```\n' + all.join('\n') + '\n```\n', { family });
    expect(r).toMatchObject({ replaced: 0, examples: [], rtl: false });
    expect(await read(r.bytes)).toEqual([...styles, 'code'].flatMap(() => all));
    expect(r.bytes.length).toBeLessThan(250_000); // only the letters used, not the whole fonts
  });
  it.each(['sans', 'serif', 'mono'] as const)('does the same for plain text (%s)', async (family) => {
    const r = await make(all.join('\r\n'), { family, source: 'text' });
    expect(r.replaced).toBe(0);
    expect(await read(r.bytes)).toEqual(all);
  });
  it('draws tables, headings, lists and quotes with letters outside Latin', async () => {
    const r = await make('# Łódź\n\n- Київ\n- [x] İzmir\n\n> Львів\n\n| Місто | Şehir |\n|--|--|\n| Одеса | Muğla |\n');
    expect(r.replaced).toBe(0);
    expect((await read(r.bytes)).join('\n')).toMatch(/^Łódź\n• Київ\n\[x\] İzmir\nЛьвів\nМісто \| Şehir\n-+\+-+\nОдеса \| Muğla$/);
    expect((await PDFDocument.load(r.bytes)).getTitle()).toBe('Łódź');
  });
  it('fetches only the font styles that are used, each file once', async () => {
    loadFont.mockClear();
    await make('a', { source: 'text' });
    expect(files()).toEqual(['LiberationSans-Regular.ttf']);
    loadFont.mockClear();
    await make('# a\n\nb `c`\n\n> d\n', { family: 'serif' });
    expect(files()).toEqual(['LiberationMono-Regular.ttf', 'LiberationSerif-Bold.ttf', 'LiberationSerif-Italic.ttf', 'LiberationSerif-Regular.ttf']);
    loadFont.mockClear();
    await make('a `b`', { family: 'mono' });
    expect(files()).toEqual(['LiberationMono-Regular.ttf']);
  });
  it('produces a PDF with the right page count', async () => {
    const r = await make('# Hello\n\nWorld **bold**.\n\n- a\n- b\n\n```\ncode\n```\n', { pageNumbers: true });
    expect(new TextDecoder().decode(r.bytes.slice(0, 5))).toBe('%PDF-');
    expect(r.pages).toBe(1);
    expect((await read(r.bytes)).at(-1)).toBe('1 / 1');
    const long = await make(Array.from({ length: 300 }, (_, i) => `Line ${i} of text`).join('\n\n'));
    expect(long.pages).toBeGreaterThan(3);
  });
  it('reports characters it cannot draw instead of failing, also in code', async () => {
    const r = await make('Привет 日本 café 🙂 co\u2011op ☐ `漢ł`');
    expect(r).toMatchObject({ replaced: 4, examples: ['日', '本', '🙂', '漢'], rtl: false });
    expect(await read(r.bytes)).toEqual(['Привет ?? café ? co-op [ ] ?ł']);
  });
  it.each(['sans', 'serif', 'mono'] as const)('keeps code in a heading when there is no other code (%s)', async (family) => {
    const r = await make('# Use `npm install` now\n\ntext', { family });
    expect(r.replaced).toBe(0);
    expect(await read(r.bytes)).toEqual(['Use npm install now', 'text']);
    expect((await make('# Use `npm` now', { family }, offline)).replaced).toBe(0);
  });
  // Liberation has these zero-width characters, and pdf-lib draws them with the advance of a space.
  it.each(['sans', 'serif', 'mono'] as const)('does not show a space for zero-width characters (%s)', async (family) => {
    for (const ch of ['\u200b', '\u200c', '\u200d', '\u200e', '\u200f', '\u202a', '\u202e', '\u2060', '\u2069', '\ufeff', '\u034f']) {
      const r = await make(`foo${ch}bar`, { family, source: 'text' });
      expect(r.replaced).toBe(0);
      expect(await read(r.bytes), `U+${ch.codePointAt(0)!.toString(16)}`).toEqual(['foobar']);
    }
  });
  it('says when Hebrew is not in the right order', async () => {
    const r = await make('שלום hello 12');
    expect(r).toMatchObject({ replaced: 0, rtl: true });
    expect((await read(r.bytes)).join(' ')).toContain('hello 12'); // not turned around with the Hebrew
  });

  describe('when the fonts cannot be loaded', () => {
    const western = '# Übung\n\ncafé **“quotes”** €5 *señal*\n\n> Noël\n\n```\nfaçade\n```\n';
    it('still makes a text in a Western European language, with the fonts of the PDF reader and the same pages', async () => {
      const r = await make(western, {}, offline);
      expect(r.replaced).toBe(0);
      const normal = await make(western);
      expect(await read(r.bytes)).toEqual(await read(normal.bytes));
      expect(r.pages).toBe(normal.pages);
      expect((await fontNames(r.bytes)).every((n) => /^\/(Helvetica|Courier)/.test(n))).toBe(true);
      expect((await fontNames(normal.bytes)).every((n) => /Liberation/.test(n))).toBe(true);
    });
    it('leaves no trace of the fonts that did load', async () => {
      const r = await make(western, {}, (url) => (url.endsWith('-Regular.ttf') ? loadFont(url) : offline()));
      expect((await fontNames(r.bytes)).some((n) => /Liberation/.test(n))).toBe(false);
    });
    it.each(['Łódź', 'Київ', 'Iğdır', '日本'])('explains it for a text that needs them (%s)', async (text) => {
      await expect(make(text, {}, offline)).rejects.toMatchObject({ kind: 'assets' });
    });
  });

  it('rejects input that has nothing to print, before any font is fetched', async () => {
    loadFont.mockClear();
    await expect(make('<!-- only a comment -->')).rejects.toThrow(/nothing/i);
    await expect(make('  ')).rejects.toThrow();
    await expect(make('x'.repeat(500_001))).rejects.toThrow(/too long/);
    expect(loadFont).not.toHaveBeenCalled();
  });
});
