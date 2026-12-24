import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { Fixture, docx, level, listed, para, picture, text, wrapXml } from './docx-fixture';
import { safeLink } from './docx-blocks';
import { WordPdfHost, WordPdfOptions, docxToPdf } from './docx-pdf';
import { MAX_XML_CHARS, pictureIndex, prepareDocx } from './docx-prepare';
import { fontFile } from '../../shared/pdf/pdf-fonts';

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
      files: { 'word/header1.xml': wrapXml('hdr', para(text('H'))), 'word/charts/chart1.xml': '<c/>' },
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
  const place = async (xml: string) => {
    const { pictures } = await prepareDocx(await (await docx({ body: para(xml), files, rels })).arrayBuffer());
    return pictures.map((x) => (x.read ? x.place : null));
  };
  it('reads size and turn, and trusts only its own numbers for pictures', async () => {
    expect(await place(picture('p', { cx: 1_270_000, cy: 635_000, rot: 10_800_000 }))).toEqual([{ w: 100, h: 50, turn: 180 }]);
    expect(pictureIndex('morph:3')).toBe(3);
    for (const t of [null, 'A photo', 'morph:', 'morph:1,2', 'morph:-1']) expect(pictureIndex(t)).toBeUndefined();
  });
  it('leaves out every picture of which a part is hidden in a way it cannot copy', async () => {
    const shape = (spPr: string, fill = '') => picture('p', { crop: fill }).replace('</pic:spPr>', `${spPr}</pic:spPr>`);
    expect(await place(shape('<a:prstGeom prst="rect"/>', '<a:srcRect/><a:stretch><a:fillRect/></a:stretch>'))).toEqual([{ w: 100, h: 50 }]);
    for (const xml of [
      shape('<a:prstGeom prst="ellipse"/>'), shape('<a:prstGeom prst="roundRect"/>'), shape('<a:custGeom/>'),
      shape('', '<a:srcRect l="60000" r="50000"/>'), shape('', '<a:srcRect l="abc"/>'), shape('', '<a:stretch><a:fillRect l="-20000"/></a:stretch>'), shape('', '<a:tile/>'),
      picture('p').replace('<pic:pic>', '<w:wgp><pic:pic>').replace('</pic:pic>', '</pic:pic></w:wgp>'),
    ]) expect(await place(xml)).toEqual([null]);
  });
  it('leaves out a picture that has alternatives for its crop', async () => {
    const xml = picture('p', { crop: '<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="x"><a:srcRect b="50000"/></mc:Choice></mc:AlternateContent>' });
    expect(await place(xml)).toEqual([null]);
  });
  it('knows a crop with other prefixes', async () => {
    const xml = picture('p', { crop: '<x:srcRect xmlns:x="http://schemas.openxmlformats.org/drawingml/2006/main" b="50000"></x:srcRect>' });
    expect(await place(xml)).toEqual([{ w: 100, h: 50, crop: { l: 0, t: 0, r: 0, b: 0.5 } }]);
  });
  it('shows pictures of old drawings only when they are whole and in a plain frame', async () => {
    const old = (image: string, shape = '<v:shape type="#_x0000_t75"', end = '</v:shape>') => `<w:r><w:pict>${shape} style="width:10pt"><v:imagedata r:id="p" ${image}/>${end}</w:pict></w:r>`;
    expect(await place(old('o:title="me"') + old('croptop="0"', '<v:rect', '</v:rect>'))).toEqual([{}, {}]);
    expect(await place(old('croptop="1000f"') + old('', '<v:oval', '</v:oval>') + old('', '<v:shape type="#star"') + old('', '<v:shape type="#_x0000_t75" path="m0,0"'))).toEqual([null, null, null, null]);
    const r = await make({ body: para(text('x') + old('cropleft=".5"')), files, rels });
    expect(r.missingPictures).toBe(1);
    expect(await drawn(r.bytes)).toBe(0);
  });
  it('never puts a hidden picture into the PDF, in any way of hiding it', async () => {
    const hiddenRun = picture('p').replace('<w:r>', '<w:r><w:rPr><w:vanish/></w:rPr>');
    const styled = picture('p').replace('<w:r>', '<w:r><w:rPr><w:rStyle w:val="Gone"/></w:rPr>');
    const flagged = picture('p').replace('<wp:docPr ', '<wp:docPr hidden="1" ');
    const vml = '<w:r><w:pict><v:shape type="#_x0000_t75" style="width:1pt;visibility:hidden"><v:imagedata r:id="p"/></v:shape></w:pict></w:r>';
    const newer = `<w:r><mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"><mc:Choice Requires="wps"><w:drawing><wp:inline><wp:docPr hidden="true"/></wp:inline></w:drawing></mc:Choice><mc:Fallback>${vml.slice(5, -6)}</mc:Fallback></mc:AlternateContent></w:r>`;
    const row = `<w:tbl><w:tr><w:trPr><w:hidden/></w:trPr><w:tc>${para(picture('p'))}</w:tc></w:tr><w:tr><w:tc>${para(text('y'))}</w:tc></w:tr></w:tbl>`;
    for (const body of [para(text('x') + hiddenRun), para(text('x') + styled), para(text('x') + flagged), para(text('x') + vml), para(text('x') + newer), row]) {
      const r = await make({ body, files, rels, styles: '<w:style w:type="character" w:styleId="Gone"><w:rPr><w:vanish/></w:rPr></w:style>' });
      expect([r.missingPictures, r.notes, await drawn(r.bytes)]).toEqual([0, ['hidden'], 0]);
    }
  });
});

const MC = 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
describe('hidden text', () => {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const shown = async (f: Fixture) => { const r = await make({ ...f, body: f.body + para(text('end', '<w:vanish w:val="0"/>')) }); return { text: (await lines(r.bytes)).flat().join('|'), hidden: r.notes.includes('hidden') }; };
  const gone = { text: 'end', hidden: true };
  it.each([
    ['an empty element with a closing tag', { body: para(text('secret', '<w:vanish></w:vanish>')) }],
    ['another prefix', { body: para(`<w:r><x:rPr xmlns:x="${W}"><x:vanish/></x:rPr><w:t>secret</w:t></w:r>`) }],
    ['a comment inside', { body: para(text('secret', '<w:vanish><!-- /> --></w:vanish>')) }],
    ['the style of the text', { body: para(text('secret', '<w:rStyle w:val="H"/>')), styles: '<w:style w:type="character" w:styleId="B"><w:rPr><w:vanish/></w:rPr></w:style><w:style w:type="character" w:styleId="H"><w:basedOn w:val="B"/></w:style>' }],
    ['the default paragraph style', { body: para(text('secret')), styles: '<w:style w:type="paragraph" w:default="1" w:styleId="N"><w:rPr><w:vanish/></w:rPr></w:style>' }],
    ['the defaults of the document', { body: para(text('secret')), styles: '<w:docDefaults><w:rPrDefault><w:rPr><w:vanish/></w:rPr></w:rPrDefault></w:docDefaults>' }],
    ['a hidden table row', { body: `<w:tbl><w:tr><w:trPr><w:hidden></w:hidden></w:trPr><w:tc>${para(text('secret'))}</w:tc></w:tr></w:tbl>` }],
    ['the table style', { body: `<w:tbl><w:tblPr><w:tblStyle w:val="T"/></w:tblPr><w:tr><w:tc>${para(text('secret'))}</w:tc></w:tr></w:tbl>`, styles: '<w:style w:type="table" w:styleId="T"><w:rPr><w:vanish/></w:rPr></w:style>' }],
    ['a field around it', { body: para(`<w:fldSimple w:instr="X">${text('secret', '<w:vanish/>')}</w:fldSimple>`) }],
    ['a style whose id is written with character references', { body: para(text('secret', '<w:rStyle w:val="H&#x69;d"/>')), styles: '<w:style w:type="character" w:styleId="&#72;id"><w:rPr><w:vanish/></w:rPr></w:style>' }],
    ['a style whose id has spaces around it', { body: para(text('secret', '<w:rStyle w:val=" H "/>')), styles: '<w:style w:type="character" w:styleId=" H "><w:rPr><w:vanish/></w:rPr></w:style>' }],
    ['the second of two styles with one id', { body: para(text('secret', '<w:rStyle w:val="H"/>')), styles: '<w:style w:type="character" w:styleId="H"/><w:style w:type="character" w:styleId="H"><w:rPr><w:vanish/></w:rPr></w:style>' }],
    ['the default style of text', { body: para(text('secret') + text('secret', '<w:rStyle w:val="none"/>')), styles: '<w:style w:type="character" w:default="1" w:styleId="D"><w:rPr><w:vanish/></w:rPr></w:style>' }],
    ['a part of a table style', { body: `<w:tbl><w:tblPr><w:tblStyle w:val="T"/></w:tblPr><w:tr><w:tc>${para(text('secret'))}</w:tc></w:tr></w:tbl>`, styles: '<w:style w:type="table" w:styleId="T"><w:tblStylePr w:type="firstRow"><w:rPr><w:vanish/></w:rPr></w:tblStylePr></w:style>' }],
    ['one of two alternatives in its properties', { body: para(text('secret', `<mc:AlternateContent ${MC}><mc:Choice Requires="w14"><w:b/></mc:Choice><mc:Fallback><w:vanish/></mc:Fallback></mc:AlternateContent>`)) }],
    ['alternatives in a style', { body: para(text('secret', '<w:rStyle w:val="H"/>')), styles: `<w:style w:type="character" w:styleId="H"><w:rPr><mc:AlternateContent ${MC}><mc:Choice Requires="w14"><w:vanish/></mc:Choice></mc:AlternateContent></w:rPr></w:style>` }],
  ] as [string, Fixture][])('stays out when hidden by %s', async (_, f) => expect(await shown(f)).toEqual(gone));
  it('stays out of the notes too', async () => {
    const r = await make({ body: para(text('a') + '<w:r><w:footnoteReference w:id="2"/></w:r>'), footnotes: `<w:footnote w:id="2">${para(text('note') + text('secret', '<w:vanish></w:vanish>'))}</w:footnote>` });
    expect((await lines(r.bytes))[0].join(' ')).toMatch(/1 note$/);
  });
  it('shows no line and counts no number for a paragraph that is hidden with its end', async () => {
    const item = (t: string, rPr = '') => para(text(t, rPr), `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:rPr>${rPr}</w:rPr>`);
    const r = await make({ body: item('one') + item('secret', '<w:vanish/>') + item('two'), numbering: `<w:abstractNum w:abstractNumId="0">${level(0, 'decimal', '%1.')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>` });
    expect((await lines(r.bytes))[0].join(' ')).toBe('1. one 2. two');
  });
  it('shows no text that stands in the code of a field, and keeps what follows a field that never ends', async () => {
    const fld = (type: string) => `<w:r><w:fldChar w:fldCharType="${type}"/></w:r>`;
    const code = `${fld('begin')}${text('secret')}<w:r><w:instrText> IF </w:instrText></w:r>${fld('begin')}${text('inner')}${fld('separate')}${text('nested')}${fld('end')}${fld('separate')}${text('result')}${fld('end')}`;
    expect((await shown({ body: para(code + text(' after')) })).text).toBe('result after|end');
    expect((await shown({ body: para(fld('begin') + text('open')) })).text).toBe('open|end');
  });
  it('shows the new form of something, not an older one with other text', async () => {
    const box = (t: string) => `<w:txbxContent>${para(text(t))}</w:txbxContent>`;
    const shape = (t: string) => `<w:drawing><wp:inline><wp:docPr id="1" name="b"/><a:graphic><a:graphicData><wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:txbx>${box(t)}</wps:txbx></wps:wsp></a:graphicData></a:graphic></wp:inline></w:drawing>`;
    const both = (choice: string, older: string) => para(`<w:r><mc:AlternateContent ${MC}><mc:Choice Requires="wps">${choice}</mc:Choice><mc:Fallback>${older}</mc:Fallback></mc:AlternateContent></w:r>`);
    const old = `<w:pict><v:rect><v:textbox>${box('secret draft')}</v:textbox></v:rect></w:pict>`;
    expect((await shown({ body: both(shape('final'), old) })).text).toBe('final|end');
    const r = await make({ body: both('<w:drawing/>', old) + para(text('x')) });
    expect([(await lines(r.bytes))[0], r.notes]).toEqual([['x'], ['boxes']]);
  });
  it('says when an inserted document or text it does not know is left out', async () => {
    for (const extra of ['<w:altChunk r:id="c"/>', `<x:new xmlns:x="urn:new">${para(text('lost'))}</x:new>`]) expect((await make({ body: para(text('x')) + extra })).notes).toEqual(['boxes']);
    expect((await make({ body: para(text('x') + `<w:moveFrom>${text('old')}</w:moveFrom>`) })).notes).toEqual(['changes']);
  });
  it('does not take text after a hidden start of a field with it', async () => {
    const fld = (type: string) => `<w:r><w:rPr><w:vanish/></w:rPr><w:fldChar w:fldCharType="${type}"/></w:r>`;
    expect((await shown({ body: para(`${fld('begin')}<w:r><w:rPr><w:vanish/></w:rPr><w:instrText>XE "x"</w:instrText></w:r>${fld('end')}${text('seen')}`) }))).toEqual({ text: 'seen|end', hidden: false });
  });
});

describe('what Word files also have', () => {
  const br = '<w:r><w:br w:type="page"/></w:r>';
  const pages = async (f: Fixture) => (await lines((await make(f)).bytes)).map((l) => l.join(' '));
  it('keeps the text of simple fields and of writing directions', async () => {
    expect(await pages({ body: para(`${text('a ')}<w:fldSimple w:instr=" REF x ">${text('field')}</w:fldSimple><w:bdo w:val="ltr">${text(' b')}</w:bdo>`) })).toEqual(['a field b']);
  });
  it('starts a new page before a paragraph that asks for it, itself or by its style', async () => {
    const styles = '<w:style w:type="paragraph" w:styleId="C"><w:pPr><w:pageBreakBefore/></w:pPr></w:style>';
    expect(await pages({ styles, body: para(text('one'), '<w:pageBreakBefore/>') + para(text('two'), '<w:pStyle w:val="C"/>') + para(text('still two'), '<w:pStyle w:val="C"/><w:pageBreakBefore w:val="0"/>') + para(text('three'), '<w:pageBreakBefore/>') })).toEqual(['one', 'two still two', 'three']);
  });
  it('starts a new page for a new section, unless that one goes on on the same page', async () => {
    const sect = (type = '') => `<w:sectPr>${type ? `<w:type w:val="${type}"/>` : ''}</w:sectPr>`;
    expect(await pages({ body: para(text('one'), sect()) + para(text('two'), sect()) + para(text('still two'), sect('continuous')) + para(text('three'), sect('oddPage')) + sect('continuous') })).toEqual(['one', 'two still two', 'three']);
  });
  it('takes the number of a list to the page of its text', async () => {
    const numbering = `<w:abstractNum w:abstractNumId="0">${level(0, 'decimal', '%1.')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`;
    const item = (inner: string) => para(inner, '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>');
    expect(await pages({ numbering, body: item(text('one')) + item(br + text('two')) + item(text('three') + br) + para(text('end')) })).toEqual(['1. one', '2. two 3. three', 'end']);
  });
  it('lines paragraphs up like the default style says', async () => {
    const x = async (styles: string, pPr = '') => (await read((await make({ styles, body: para(text('hi'), pPr) })).bytes))[0].find((i) => i.str === 'hi')!.transform[4];
    const right = '<w:style w:type="paragraph" w:default="1" w:styleId="N"><w:pPr><w:jc w:val="right"/></w:pPr></w:style>';
    expect(await x(right)).toBeGreaterThan(500);
    expect(await x(right, '<w:jc w:val="left"/>')).toBeCloseTo(56);
    expect(await x('<w:docDefaults><w:pPrDefault><w:pPr><w:jc w:val="right"/></w:pPr></w:pPrDefault></w:docDefaults>')).toBeGreaterThan(500);
  });
  it('lets text turn off what its style turns on', async () => {
    loadFont.mockClear();
    const styles = '<w:style w:type="paragraph" w:styleId="S"><w:rPr><w:b/><w:i/></w:rPr></w:style><w:style w:type="character" w:styleId="B"><w:rPr><w:b/></w:rPr></w:style>';
    await make({ styles, body: para(text('plain', '<w:b w:val="0"/><w:i w:val="false"/>'), '<w:pStyle w:val="S"/>') + para(text('upright bold', '<w:i w:val="0"/>'), '<w:pStyle w:val="S"/>') + para(text('both cancel', '<w:rStyle w:val="B"/>'), '<w:pStyle w:val="S"/>') });
    expect(loadFont.mock.calls.map(([u]) => /-(\w+)\.ttf/.exec(u)![1]).sort()).toEqual(['Bold', 'Italic', 'Regular']);
  });
  it('puts the cells of a row that starts further right in their columns', async () => {
    const tc = (t: string) => `<w:tc>${para(text(t))}</w:tc>`;
    const items = (await read((await make({ body: `<w:tbl><w:tr>${tc('a1')}${tc('b1')}</w:tr><w:tr><w:trPr><w:gridBefore w:val="1"/></w:trPr>${tc('b2')}</w:tr></w:tbl>` })).bytes))[0];
    const at = (t: string) => items.find((i) => i.str === t)!.transform[4];
    expect(at('b2')).toBeCloseTo(at('b1'));
    expect(at('b2')).toBeGreaterThan(at('a1'));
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
  it('counts list numbers as text, and all XML parts together', async () => {
    const numbering = `<w:abstractNum w:abstractNumId="0">${level(0, 'decimal', 'x'.repeat(250))}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`;
    expect((await failure(make({ numbering, body: listed(1, 0, 'x').repeat(13_000) }))).message).toBe('This document is too long for one PDF.');
    const half = `<!--${' '.repeat(MAX_XML_CHARS / 2)}-->`;
    expect((await failure(make({ body: half + para(text('x')), styles: half }))).kind).toBe('too_large');
  }, 60_000);
  it('never reads the comments', async () => {
    const r = await make({ body: para(text('x')), files: { 'word/comments.xml': '<broken' }, rels: [{ id: 'c', kind: 'comments', target: 'comments.xml' }] });
    expect(r.pages).toBe(1);
  });
  it('is quick with input made to be slow', async () => {
    const start = performance.now();
    await make({ body: para(text('x')) + `<w:p w:x="${"' ".repeat(100_000)}">${text(' '.repeat(200_000) + 'x')}</w:p>` + '<w:drawing>'.repeat(200) + '</w:drawing>'.repeat(200) });
    expect(performance.now() - start).toBeLessThan(10_000);
  }, 30_000);
  it('writes a long id of a style or link once, not with every paragraph', async () => {
    const id = '&amp;'.repeat(50_000);
    const body = '<w:p/>'.repeat(3000) + para(`<w:hyperlink r:id="${id}">${text('link')}</w:hyperlink>`);
    const f = await docx({ body, styles: `<w:style w:type="paragraph" w:default="1" w:styleId="${id}"/>`, rels: [{ id, kind: 'hyperlink', target: 'https://example.org/', external: true }] });
    const { arrayBuffer } = await prepareDocx(await f.arrayBuffer());
    expect(arrayBuffer.byteLength).toBeLessThan(1_000_000);
  });
  it('stops when the copy gets too large, and at elements nested too deep', async () => {
    const field = '<w:r><w:rPr><w:vanish/></w:rPr><w:instrText>' + 'x'.repeat(100_000) + '</w:instrText></w:r>';
    const gone = (t: string) => para(t, '<w:rPr><w:vanish/></w:rPr>');
    expect((await failure(make({ body: gone(field) + gone('').repeat(2000) }))).kind).toBe('too_large'); // carried from one hidden paragraph to the next
    expect((await failure(make({ body: '<w:smartTag>'.repeat(600) + '</w:smartTag>'.repeat(600) }))).kind).toBe('docx_invalid');
  }, 30_000);
});
