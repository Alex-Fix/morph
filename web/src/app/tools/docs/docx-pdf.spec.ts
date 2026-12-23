import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { Fixture, docx, level, listed, para, picture, text } from './docx-fixture';
import { safeLink } from './docx-blocks';
import { WordPdfHost, WordPdfOptions, docxToPdf } from './docx-pdf';
import { markDocument, readPlacement } from './docx-prepare';
import { fontFile } from './pdf-fonts';

// The tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
type Fs = { readFileSync(p: string): Uint8Array };
let fs: Fs;
beforeAll(async () => { const name = 'node:fs'; fs = (await import(/* @vite-ignore */ name)) as Fs; });

const redraw = vi.fn<WordPdfHost['redraw']>(async () => null);
const loadFont = vi.fn(async (url: string) => new Uint8Array(fs.readFileSync(url)));
const make = async (f: Fixture | Blob, o: Partial<WordPdfOptions> = {}) =>
  docxToPdf({ blob: f instanceof Blob ? f : await docx(f), page: 'a4', family: 'sans', pageNumbers: false, fontsUrl: 'public/fonts/liberation-2.1.5/', ...o }, { loadFont, redraw });

interface Item { str: string; transform: number[]; hasEOL: boolean; width: number }
/** What pdf.js finds in the PDF: the pieces of text of each page. */
async function read(bytes: Uint8Array): Promise<Item[][]> {
  const { getDocument } = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as { getDocument(o: object): { promise: Promise<{ numPages: number; getPage(n: number): Promise<{ getTextContent(): Promise<{ items: Item[] }> }> }>; destroy(): Promise<void> } };
  const task = getDocument({ data: bytes.slice(), verbosity: 0 });
  const pdf = await task.promise;
  const pages: Item[][] = [];
  for (let i = 1; i <= pdf.numPages; i++) pages.push((await (await pdf.getPage(i)).getTextContent()).items);
  await task.destroy();
  return pages;
}
const lines = async (bytes: Uint8Array) => (await read(bytes)).map((items) => items.map((i) => i.str + (i.hasEOL ? '\n' : '')).join('').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean));
const failure = (p: Promise<unknown>) => p.then(() => { throw new Error('no error'); }, (e: ToolError) => e);

/** A real PNG and JPEG of 2 by 1 pixels. */
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const PNG = b64('iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGP4z8DAwPAfAAcAAf9rJ5sSAAAAAElFTkSuQmCC');

describe('languages', () => {
  const samples: Record<string, string> = {
    en: 'The quick brown fox jumps over “the” lazy dog – don’t… office fluff', pl: 'Zażółć gęślą jaźń ZAŻÓŁĆ GĘŚLĄ JAŹŃ', uk: 'Щастя єднає їжака ґречно ЄІЇҐ об’єкт № 7, 100 ₴', de: 'Größe Übung Äpfel ẞ 5 € „Zitat“',
    es: '¿Qué? ¡Año, señal, pingüino! ÁÉÍÓÚÑ', fr: 'Cœur, œuvre, façade, île, Noël « guillemets » Ÿ', pt: 'Ação, coração, não, você, à toa', it: 'Perché, città, più, lunedì, virtù', tr: 'Pijamalı hasta yağız şoföre çabucak güvendi İIıi ŞĞÜÖÇ',
  };
  it.each(['sans', 'serif'] as const)('come back out of the PDF letter by letter (%s)', async (family) => {
    const styles = ['', '<w:b/>', '<w:i/>', '<w:b/><w:i/>'];
    const all = Object.values(samples);
    const r = await make({ body: styles.flatMap((s) => all.map((t) => para(text(t, s)))).join('') }, { family });
    expect(r).toMatchObject({ replaced: 0, notes: [], missingPictures: 0 });
    expect((await lines(r.bytes)).flat()).toEqual(styles.flatMap(() => all));
    expect(r.bytes.length).toBeLessThan(200_000); // only the letters used, not 1.6 MB of fonts
  });
  it('only fetches the font styles that are used', async () => {
    loadFont.mockClear();
    await make({ body: para(text('a') + text('b', '<w:i/>')) });
    expect(loadFont.mock.calls.map(([u]) => u.split('/').pop())).toEqual(['LiberationSans-Regular.ttf', 'LiberationSans-Italic.ttf']);
    expect(fontFile('serif', 'boldItalic')).toBe('LiberationSerif-BoldItalic.ttf');
  });
  it('shows characters the fonts lack as "?", counts them, and says when text runs from right to left', async () => {
    const r = await make({ body: para(text('a漢b漢 🙂 co\u2011op ☐')) + para(text('שלום')) });
    expect(r).toMatchObject({ replaced: 3, examples: ['漢', '🙂'], notes: ['rtl'] });
    expect((await lines(r.bytes))[0][0]).toBe('a?b? ? co-op [ ]');
  });
});

describe('text', () => {
  it('keeps headings, lists with their numbers, tables and footnotes, in reading order', async () => {
    const r = await make({
      styles: '<w:style w:type="paragraph" w:styleId="H1"><w:name w:val="heading 1"/></w:style>',
      numbering: `<w:abstractNum w:abstractNumId="0">${level(0, 'decimal', '%1.')}${level(1, 'lowerLetter', '%2)')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`,
      footnotes: `<w:footnote w:id="2">${para(text('The note'))}</w:footnote>`,
      body: para(text('Contract'), '<w:pStyle w:val="H1"/>') + listed(1, 0, 'Scope') + listed(1, 1, 'first') + listed(1, 1, 'second') + listed(1, 0, 'Price')
        + `<w:tbl><w:tr><w:tc>${para(text('A1'))}${para(text('A1b'))}</w:tc><w:tc>${para(text('B1'))}</w:tc></w:tr></w:tbl>`
        + para(text('End') + '<w:r><w:footnoteReference w:id="2"/></w:r>'),
    });
    const all = (await lines(r.bytes))[0].join(' ').replace(/ +/g, ' ');
    expect(all).toMatch(/^Contract 1\. Scope a\) first b\) second 2\. Price A1 A1b B1 End ?1 1 The note$/);
  });
  it('breaks pages where the document does and numbers them', async () => {
    const r = await make({ body: para(text('one')) + para('<w:r><w:br w:type="page"/></w:r>' + text('two')) + para('<w:r><w:br w:type="page"/></w:r>') }, { pageNumbers: true });
    expect(await lines(r.bytes)).toEqual([['one', '1 / 2'], ['two', '2 / 2']]);
  });
  it('uses the chosen page size', async () => {
    const page = (await PDFDocument.load((await make({ body: para(text('x')) }, { page: 'letter' })).bytes)).getPage(0);
    expect(page.getSize()).toEqual({ width: 612, height: 792 });
  });
  it('never breaks a line inside a word that Word cut into several pieces', async () => {
    const r = await make({ body: para(Array.from({ length: 60 }, () => text('agree') + text('ment', '<w:b/>') + text('s') + text(' ')).join('')) });
    for (const l of (await lines(r.bytes))[0]) expect(l.replace(/ /g, '')).toMatch(/^(agreements)+$/);
  });
  it('leaves out hidden text and says so', async () => {
    const r = await make({ body: para(text('seen') + text('secret', '<w:b/><w:vanish/><w:highlight w:val="yellow"/>') + text(' too', '<w:vanish w:val="0"/>')) });
    expect((await lines(r.bytes))[0]).toEqual(['seen too']);
    expect(r.notes).toEqual(['hidden']);
  });
  it('says what else is missing: headers, charts, equations, comments and tracked changes', async () => {
    const r = await make({
      body: para(text('a') + '<w:del w:id="1"><w:r><w:delText>gone</w:delText></w:r></w:del>' + '<w:ins w:id="2">' + text('new') + '</w:ins><m:oMath><m:r><m:t>x</m:t></m:r></m:oMath><w:r><w:commentReference w:id="0"/></w:r>'),
      files: { 'word/header1.xml': '<w:hdr><w:p><w:r><w:t>H</w:t></w:r></w:p></w:hdr>', 'word/charts/chart1.xml': '<c/>' },
      rels: [{ id: 'h', kind: 'header', target: 'header1.xml' }],
    });
    expect(new Set(r.notes)).toEqual(new Set(['headers', 'charts', 'equations', 'changes', 'comments']));
    expect((await lines(r.bytes))[0]).toEqual(['anew']);
  });
  it('keeps nothing about the file or its author in the PDF', async () => {
    const pdf = await PDFDocument.load((await make({ body: para(text('x')), files: { 'docProps/core.xml': '<cp><dc:creator>Jane</dc:creator></cp>' } })).bytes);
    expect([pdf.getTitle(), pdf.getAuthor(), pdf.getSubject(), pdf.getCreator()]).toEqual(['Document', undefined, undefined, 'Morph']);
  });
});

describe('links', () => {
  it('makes web and mail addresses clickable and nothing else', async () => {
    const link = (id: string, t: string) => `<w:hyperlink r:id="${id}">${text(t)}</w:hyperlink>`;
    const targets = ['https://example.org/a(b)?q=1', 'mailto:a@example.org', 'javascript:alert(1)', 'file:///C:/secret.txt'];
    const r = await make({ body: targets.map((_, i) => para(link(`l${i}`, `link${i}`))).join(''), rels: targets.map((target, i) => ({ id: `l${i}`, kind: 'hyperlink', target, external: true as const })) });
    const page = (await PDFDocument.load(r.bytes)).getPage(0);
    const uris = (page.node.lookup(PDFName.of('Annots'), PDFArray).asArray()).map((ref) => page.doc.context.lookup(ref, PDFDict).lookup(PDFName.of('A'), PDFDict).lookup(PDFName.of('URI'), PDFString).decodeText());
    expect(uris).toEqual(['https://example.org/a%28b%29?q=1', 'mailto:a@example.org']);
    expect((await lines(r.bytes))[0]).toEqual(['link0', 'link1', 'link2', 'link3']);
  });
  it('never lets an address end its own text inside the PDF', () => {
    expect(safeLink('mailto:a)/S/JavaScript(\\')).toBe('mailto:a%29/S/JavaScript%28%5C');
    expect(safeLink('mailto:a b\u0007é')).toMatch(/^mailto:[\x21-\x7e]+$/);
    for (const bad of ['', 'x', 'data:text/html,x', 'JaVaScRiPt:1', `https://a.example/${'x'.repeat(3000)}`]) expect(safeLink(bad)).toBeUndefined();
  });
});

describe('pictures', () => {
  const files = { 'word/media/a.png': PNG, 'word/media/b.wmf': new Uint8Array(50) };
  const rels = [{ id: 'p', kind: 'image', target: 'media/a.png' }, { id: 'w', kind: 'image', target: 'media/b.wmf' }, { id: 'gone', kind: 'image', target: 'media/none.png' }];
  const drawn = async (bytes: Uint8Array) => PDFDocument.load(bytes).then((d) => d.context.enumerateIndirectObjects().filter(([, o]) => /\/Subtype \/Image/.test(o.toString().slice(0, 400))).length);

  it('embeds a picture once, however often it is used, and counts those it cannot show', async () => {
    const r = await make({ body: para(picture('p') + picture('p') + picture('w') + picture('gone')), files, rels });
    expect(r.missingPictures).toBe(2);
    expect(await drawn(r.bytes)).toBe(1);
  });
  it('never asks the network for a linked picture', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch');
    const r = await make({ body: para(text('x')) + para(picture('x').replace('r:embed', 'r:link')), rels: [{ id: 'x', kind: 'image', target: 'https://tracker.example/p.png', external: true }] });
    expect(r.missingPictures).toBe(1);
    expect(fetched).not.toHaveBeenCalled();
    fetched.mockRestore();
  });
  it('has a cropped or turned picture made again, and leaves it out where that is not possible', async () => {
    const crop = '<a:srcRect l="25000" r="10%"/>';
    redraw.mockClear();
    const body = para(text('x')) + para(picture('p', { crop, rot: 5_400_000 }));
    expect((await make({ body, files, rels })).missingPictures).toBe(1);
    expect(redraw.mock.calls[0][2]).toMatchObject({ crop: { l: 0.25, t: 0, r: 0.1, b: 0 }, turn: 90 });
    redraw.mockResolvedValueOnce(PNG);
    expect((await make({ body, files, rels })).missingPictures).toBe(0);
  });
  it('passes size, crop and turn through the title, and trusts only its own titles', () => {
    const title = /title="([^"]*)"/.exec(markDocument(picture('p', { cx: 1_270_000, cy: 635_000 })))![1];
    expect(readPlacement(title)).toEqual({ w: 100, h: 50 });
    for (const t of [null, 'A photo', 'morph:{}', 'morph:1,2', 'morph:1,1,0,0,0,0,45,0x']) expect(readPlacement(t)).toEqual({});
    const old = markDocument('<v:imagedata r:id="p" o:title="me" croptop="1000f"/>');
    expect(readPlacement(/o:title="([^"]*)"/.exec(old)![1])).toEqual({ skip: true });
    expect(old).not.toContain('"me"');
  });
});

describe('files that cannot be converted', () => {
  it.each([
    ['not a ZIP file', new Blob(['hello'.repeat(50)]), 'docx_invalid'],
    ['an empty file', new Blob([]), 'docx_invalid'],
  ])('says so for %s', async (_, blob, kind) => expect((await failure(make(blob))).kind).toBe(kind));
  it('says so for broken XML, an empty document and one that is too long', async () => {
    expect((await failure(make({ body: '<w:p><w:r>' }))).kind).toBe('docx_invalid');
    expect((await failure(make({ body: para('') }))).kind).toBe('empty');
    expect((await failure(make({ body: para('<w:r><w:br w:type="page"/></w:r>' + text('x')).repeat(502) }))).kind).toBe('too_many_pages');
  });
  it('passes on that the fonts could not be loaded, and hides the words of an unknown error', async () => {
    loadFont.mockRejectedValueOnce(new ToolError('fonts', 'assets'));
    expect((await failure(make({ body: para(text('x')) }))).kind).toBe('assets');
    loadFont.mockRejectedValueOnce(new Error('text of the document'));
    expect(await failure(make({ body: para(text('x')) }))).toMatchObject({ kind: 'convert_failed', message: 'This document could not be turned into a PDF.' });
  });
});
