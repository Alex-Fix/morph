import fontkit from '@pdf-lib/fontkit';
import { PDFArray, PDFBool, PDFDict, PDFDocument, PDFFont, PDFHexString, PDFInvalidObject, PDFName, PDFRawStream, PDFRef, PDFString, StandardFonts, TextAlignment, decodePDFRawStream, degrees } from 'pdf-lib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { inBlocks } from '../../shared/pdf/pdf-fonts';
import { FormFieldInfo, FormInfo, FormValue, addsFont, checkValue } from './pdf-form-model';
import { ShownReader, stringBytes, unpack } from './form-shown';
import { decodeLong } from './long-text';
import { canFill, describeChars, isWinAnsi, unencodableChars } from './form-chars';
import { dropAnnots } from './pdf-form';
import { runPdf } from './pdf-ops';

/** `raw` saves the file exactly as built (pdf-lib would otherwise draw missing appearances and rewrite /DA on save). */
async function build(setup: (doc: PDFDocument, page: ReturnType<PDFDocument['addPage']>) => void, pages = 1, raw = false): Promise<Blob> {
  const doc = await PDFDocument.create();
  const first = doc.addPage([400, 400]);
  for (let i = 1; i < pages; i++) doc.addPage([400, 400]);
  setup(doc, first);
  return new Blob([(await doc.save({ updateFieldAppearances: !raw })) as BlobPart]);
}

function sampleForm(doc: PDFDocument, page: ReturnType<PDFDocument['addPage']>) {
  const form = doc.getForm();
  const box = { x: 20, y: 300, width: 150, height: 24 };
  form.createTextField('name').addToPage(page, box);
  const note = form.createTextField('note');
  note.enableMultiline();
  note.addToPage(page, { ...box, y: 250, height: 60 });
  const short = form.createTextField('code');
  short.setMaxLength(4);
  short.addToPage(page, { ...box, y: 200 });
  form.createCheckBox('agree').addToPage(page, { x: 20, y: 150, width: 20, height: 20 });
  const radio = form.createRadioGroup('size');
  radio.addOptionToPage('small', page, { x: 20, y: 100, width: 16, height: 16 });
  radio.addOptionToPage('large', page, { x: 60, y: 100, width: 16, height: 16 });
  const dd = form.createDropdown('country');
  dd.addOptions(['Poland', 'Germany']);
  dd.addToPage(page, { ...box, y: 60 });
  const list = form.createOptionList('tags');
  list.addOptions(['a', 'b', 'c']);
  list.enableMultiselect();
  list.addToPage(page, { x: 200, y: 60, width: 100, height: 60 });
}

const read = async (file: Blob): Promise<FormInfo> => (await runPdf({ op: 'form-read', file })).form!;
const byName = (f: FormInfo, n: string) => f.fields.find((x) => x.name === n)!;
const fontsUrl = 'public/fonts/liberation-2.1.5/';
// The tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
type Fs = { readFileSync(p: string): Uint8Array };
let fs: Fs;
beforeAll(async () => { const name = 'node:fs'; fs = (await import(/* @vite-ignore */ name)) as Fs; });
const loadFont = async (url: string) => new Uint8Array(fs.readFileSync(url));
const fill = (file: Blob, vals: Record<string, FormValue>, info: FormInfo, flatten = false, load = loadFont) =>
  runPdf({ op: 'form-fill', file, flatten, fontsUrl, values: Object.entries(vals).map(([n, v]) => [byName(info, n).id, v] as [number, FormValue]) }, undefined, undefined, load);

describe('form-read', () => {
  it('lists every kind of field with its page and settings', async () => {
    const file = await build((d, p) => {
      sampleForm(d, p);
      d.getForm().createButton('go').addToPage('Go', d.getPage(0), { x: 300, y: 300, width: 50, height: 20 });
    });
    const info = await read(file);
    expect(info.xfa).toBe(false);
    expect(info.fields.map((f) => f.kind)).toEqual(['text', 'text', 'text', 'checkbox', 'radio', 'dropdown', 'list', 'skipped']);
    expect(byName(info, 'note').multiline).toBe(true);
    expect(byName(info, 'code').maxLength).toBe(4);
    expect(byName(info, 'size').options).toEqual(['small', 'large']);
    expect(byName(info, 'country').options).toEqual(['Poland', 'Germany']);
    expect(byName(info, 'tags').multiSelect).toBe(true);
    expect(byName(info, 'go').skip).toBe('button');
    expect(info.fields.every((f) => f.page === 1)).toBe(true);
  });

  it('tells the page of a field on a later page', async () => {
    const file = await build((d) => d.getForm().createTextField('second').addToPage(d.getPage(1), { x: 10, y: 10, width: 100, height: 20 }), 3);
    expect((await read(file)).fields[0].page).toBe(2);
  });

  it('marks read-only fields', async () => {
    const file = await build((d, p) => {
      const t = d.getForm().createTextField('locked');
      t.setText('fixed');
      t.enableReadOnly();
      t.addToPage(p, { x: 10, y: 10, width: 100, height: 20 });
    });
    const f = byName(await read(file), 'locked');
    expect(f.readOnly).toBe(true);
    expect(f.value).toBe('fixed');
  });

  it('reports a PDF without a form', async () => {
    await expect(read(await build(() => undefined))).rejects.toMatchObject({ kind: 'pdf_no_form' });
  });

  it('reports an empty AcroForm and an XFA-only form', async () => {
    const file = await build((d) => {
      d.getForm(); // creates an empty AcroForm
    });
    await expect(read(file)).rejects.toMatchObject({ kind: 'pdf_no_form' });
    const xfa = await build((d) => {
      const acro = d.getForm().acroForm.dict;
      acro.set(PDFName.of('XFA'), d.context.obj([PDFString.of('x')]));
    });
    await expect(read(xfa)).rejects.toMatchObject({ kind: 'pdf_xfa' });
  });

  it('flags XFA next to real fields and drops it from the saved file', async () => {
    const plain = await build((d, p) => d.getForm().createTextField('a').addToPage(p, { x: 10, y: 10, width: 100, height: 20 }));
    const withXfa = await PDFDocument.load(await plain.arrayBuffer());
    withXfa.getForm().acroForm.dict.set(PDFName.of('XFA'), withXfa.context.obj([PDFString.of('x')]));
    const file = new Blob([(await withXfa.save({ updateFieldAppearances: false })) as BlobPart]);
    const info = await read(file);
    expect(info.xfa).toBe(true);
    const out = await fill(file, { a: 'hi' }, info);
    const doc = await PDFDocument.load(out.files[0].bytes);
    expect(doc.getForm().acroForm.dict.has(PDFName.of('XFA'))).toBe(false);
  });

  it('reports a password-protected PDF', async () => {
    const enc = new Blob([new TextEncoder().encode('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R/Encrypt<</Filter/Standard>>>>\n%%EOF')]);
    await expect(runPdf({ op: 'form-read', file: enc })).rejects.toBeInstanceOf(Error);
  });

  it('refuses a file over the size limit', async () => {
    const big = { size: 101 * 1024 * 1024 } as Blob;
    await expect(runPdf({ op: 'form-read', file: big })).rejects.toMatchObject({ kind: 'pdf_too_big' });
  });
});

describe('form-fill', () => {
  it('fills text, checkbox, radio, dropdown and option list and reads the values back', async () => {
    const file = await build(sampleForm);
    const info = await read(file);
    const out = await fill(file, { name: 'Ada', note: 'line 1\nline 2', code: 'ABCD', agree: true, size: 'large', country: ['Germany'], tags: ['a', 'c'] }, info);
    const back = await read(new Blob([out.files[0].bytes]));
    expect(byName(back, 'name').value).toBe('Ada');
    expect(byName(back, 'note').value).toBe('line 1\nline 2');
    expect(byName(back, 'code').value).toBe('ABCD');
    expect(byName(back, 'agree').value).toBe(true);
    expect(byName(back, 'size').value).toBe('large');
    expect(byName(back, 'country').value).toEqual(['Germany']);
    expect(byName(back, 'tags').value).toEqual(['a', 'c']);
  });

  it('sets NeedAppearances so viewers redraw the fields', async () => {
    const file = await build(sampleForm);
    const out = await fill(file, { name: 'Ada' }, await read(file));
    const doc = await PDFDocument.load(out.files[0].bytes);
    expect(doc.getForm().acroForm.dict.get(PDFName.of('NeedAppearances'))?.toString()).toBe('true');
  });

  it('can untick, clear and empty values', async () => {
    const file = await build(sampleForm);
    const first = await fill(file, { name: 'Ada', agree: true, size: 'small', country: ['Poland'] }, await read(file));
    const f2 = new Blob([first.files[0].bytes]);
    const second = await fill(f2, { name: '', agree: false, size: '', country: [] }, await read(f2));
    const back = await read(new Blob([second.files[0].bytes]));
    expect(byName(back, 'name').value).toBe('');
    expect(byName(back, 'agree').value).toBe(false);
    expect(byName(back, 'size').value).toBe('');
    expect(byName(back, 'country').value).toEqual([]);
  });

  it('flattens: the fields are gone and the page keeps the text', async () => {
    const file = await build(sampleForm);
    const out = await fill(file, { name: 'Ada', agree: true }, await read(file), true);
    const doc = await PDFDocument.load(out.files[0].bytes);
    expect(doc.getForm().getFields()).toHaveLength(0);
    const annots = doc.getPage(0).node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    expect(annots?.size() ?? 0).toBe(0);
    await expect(read(new Blob([out.files[0].bytes]))).rejects.toMatchObject({ kind: 'pdf_no_form' });
  });

  it('refuses a value longer than the field allows', async () => {
    const file = await build(sampleForm);
    await expect(fill(file, { code: 'ABCDE' }, await read(file))).rejects.toMatchObject({ kind: 'pdf_form_value' });
  });

  it('refuses characters the form font cannot show and names them', async () => {
    const file = await build(sampleForm);
    const info = await read(file);
    // The message is a fixed key: what the user typed never reaches it (it would end up in stats).
    const err = await fill(file, { name: 'Привіт 漢 שלום' }, info).catch((e: unknown) => e as Error & { kind: string; detail?: string });
    expect(err).toMatchObject({ kind: 'pdf_form_chars', message: 'These characters cannot be saved in a PDF form.' });
    expect((err as { detail?: string }).detail).toBeUndefined();
    // Latin-1 letters and the euro sign are fine.
    const ok = await fill(file, { name: 'Zaeeee Müller €' }, info);
    expect(byName(await read(new Blob([ok.files[0].bytes])), 'name').value).toBe('Zaeeee Müller €');
  });

  it('does not write read-only fields', async () => {
    const file = await build((d, p) => {
      const t = d.getForm().createTextField('locked');
      t.setText('fixed');
      t.enableReadOnly();
      t.addToPage(p, { x: 10, y: 10, width: 100, height: 20 });
      d.getForm().createTextField('free').addToPage(p, { x: 10, y: 50, width: 100, height: 20 });
    });
    const info = await read(file);
    const out = await fill(file, { locked: 'hacked', free: 'ok' }, info);
    const back = await read(new Blob([out.files[0].bytes]));
    expect(byName(back, 'locked').value).toBe('fixed');
    expect(byName(back, 'free').value).toBe('ok');
  });

  it('handles hundreds of fields', async () => {
    const file = await build((d, p) => {
      const form = d.getForm();
      for (let i = 0; i < 500; i++) form.createTextField(`f${i}`).addToPage(p, { x: 10 + (i % 10) * 35, y: 10 + Math.floor(i / 10) * 7, width: 30, height: 6 });
    });
    const t0 = Date.now();
    const info = await read(file);
    expect(info.fields).toHaveLength(500);
    const out = await runPdf({ op: 'form-fill', file, flatten: false, fontsUrl, values: info.fields.filter((_, i) => i % 5 === 0).map((f) => [f.id, `v${f.id}`] as [number, FormValue]) });
    const back = await read(new Blob([out.files[0].bytes]));
    expect(byName(back, 'f10').value).toBe('v10');
    expect(byName(back, 'f11').value).toBe('');
    expect(Date.now() - t0).toBeLessThan(20_000);
  });
});

const sigWidget = (d: PDFDocument, page: ReturnType<PDFDocument['addPage']>, name: string) => {
  const ref = d.context.register(
    d.context.obj({ Type: PDFName.of('Annot'), Subtype: PDFName.of('Widget'), FT: PDFName.of('Sig'), T: PDFString.of(name), Rect: [20, 20, 120, 50], F: 4, P: page.ref }) as PDFDict,
  );
  page.node.addAnnot(ref);
  d.getForm().acroForm.addField(ref);
  return ref;
};

const fieldNames = async (bytes: Uint8Array) => (await PDFDocument.load(bytes)).getForm().getFields().map((f) => f.getName());

describe('flatten with odd fields', () => {
  it('keeps an unsigned signature field without appearance and still flattens the rest', async () => {
    const file = await build((d, p) => {
      sampleForm(d, p);
      sigWidget(d, p, 'sig1');
    }, 1, true);
    const info = await read(file);
    expect(byName(info, 'sig1').skip).toBe('signature');
    const out = await fill(file, { name: 'Ada', agree: true }, info, true);
    expect(await fieldNames(out.files[0].bytes)).toEqual(['sig1']);
    const doc = await PDFDocument.load(out.files[0].bytes);
    expect(doc.getPage(0).node.lookupMaybe(PDFName.of('Annots'), PDFArray)?.size()).toBe(1);
  });

  it('drops a field whose widget is on no page and has no appearance', async () => {
    const file = await build((d, p) => {
      sampleForm(d, p);
      const ref = d.context.register(d.context.obj({ Type: PDFName.of('Annot'), Subtype: PDFName.of('Widget'), FT: PDFName.of('Tx'), T: PDFString.of('ghost'), Rect: [0, 0, 10, 10] }) as PDFDict);
      d.getForm().acroForm.addField(ref);
    }, 1, true);
    const info = await read(file);
    expect(byName(info, 'ghost').page).toBeNull();
    const out = await fill(file, { name: 'Ada' }, info, true);
    expect(await fieldNames(out.files[0].bytes)).toEqual([]);
  });

  it('names the field when an old value cannot be drawn, without a generic failure', async () => {
    const file = await build((d, p) => {
      sampleForm(d, p);
      const t = d.getForm().createTextField('old');
      t.addToPage(p, { x: 200, y: 300, width: 100, height: 20 });
      t.acroField.dict.set(PDFName.of('V'), PDFHexString.fromText('שלום'));
      d.getForm().acroForm.dict.set(PDFName.of('NeedAppearances'), PDFName.of('true'));
      const w = t.acroField.getWidgets()[0];
      w.dict.delete(PDFName.of('AP'));
    }, 1, true);
    const info = await read(file);
    const err = await fill(file, { name: 'Ada' }, info, true).catch((e: unknown) => e);
    expect(err).toMatchObject({ kind: 'pdf_form_save', message: 'A form field could not be saved.', detail: 'old' });
    // Without flattening the untouched field is simply left alone.
    const ok = await fill(file, { name: 'Ada' }, info);
    expect(byName(await read(new Blob([ok.files[0].bytes])), 'name').value).toBe('Ada');
  });
});

describe('only changed fields are redrawn', () => {
  it('keeps the appearance of an untouched field', async () => {
    const file = await build(sampleForm);
    const first = await fill(file, { name: 'Ada', code: 'AB' }, await read(file));
    const f2 = new Blob([first.files[0].bytes]);
    const apOf = async (bytes: Uint8Array, name: string) => {
      const doc = await PDFDocument.load(bytes);
      return doc.getForm().getTextField(name).acroField.getWidgets()[0].getNormalAppearance()?.toString();
    };
    const before = await apOf(first.files[0].bytes, 'code');
    const second = await fill(f2, { name: 'Bob' }, await read(f2));
    expect(await apOf(second.files[0].bytes, 'code')).toBe(before);
    expect(await apOf(second.files[0].bytes, 'name')).not.toBe(await apOf(first.files[0].bytes, 'name'));
  });
});

describe('default fonts', () => {
  const fontsOf = async (bytes: Uint8Array) => {
    const doc = await PDFDocument.load(bytes);
    return doc.getForm().acroForm.dict.lookupMaybe(PDFName.of('DR'), PDFDict)?.lookupMaybe(PDFName.of('Font'), PDFDict);
  };
  const withDa = (da: (field: 'dd' | 'agree') => string) =>
    build((d, p) => {
      sampleForm(d, p);
      const form = d.getForm();
      form.getDropdown('country').acroField.setDefaultAppearance(da('dd'));
      form.getCheckBox('agree').acroField.setDefaultAppearance(da('agree'));
      form.acroForm.dict.delete(PDFName.of('DR'));
    }, 1, true);

  it('adds Helvetica and ZapfDingbats to the form resources when changed fields name them', async () => {
    const file = await withDa((f) => (f === 'dd' ? '/Helvetica 12 Tf 0 g' : '/ZaDb 0 Tf 0 g'));
    const out = await fill(file, { country: ['Poland'], agree: true }, await read(file));
    const fonts = await fontsOf(out.files[0].bytes);
    expect(fonts?.has(PDFName.of('Helvetica'))).toBe(true);
    expect(fonts?.has(PDFName.of('ZaDb'))).toBe(true);
    expect(fonts?.lookup(PDFName.of('Helvetica'), PDFDict).get(PDFName.of('BaseFont'))?.toString()).toBe('/Helvetica');
    expect(fonts?.lookup(PDFName.of('ZaDb'), PDFDict).get(PDFName.of('BaseFont'))?.toString()).toBe('/ZapfDingbats');
  });

  it('adds a missing /Helv and leaves an existing one alone', async () => {
    const missing = await withDa(() => '/Helv 0 Tf 0 g');
    const out = await fill(missing, { country: ['Poland'] }, await read(missing));
    expect((await fontsOf(out.files[0].bytes))?.has(PDFName.of('Helv'))).toBe(true);

    const present = await build((d, p) => {
      sampleForm(d, p);
      const form = d.getForm();
      form.getDropdown('country').acroField.setDefaultAppearance('/Helv 0 Tf 0 g');
      const font = d.embedStandardFont(StandardFonts.Courier);
      form.acroForm.dict.set(PDFName.of('DR'), d.context.obj({ Font: { Helv: font.ref } }));
    }, 1, true);
    const out2 = await fill(present, { country: ['Poland'] }, await read(present));
    const fonts = await fontsOf(out2.files[0].bytes);
    expect(fonts?.lookup(PDFName.of('Helv'), PDFDict).get(PDFName.of('BaseFont'))?.toString()).toBe('/Courier');
    // pdf-lib rewrites a drawn field's /DA to /Helvetica, so that one is listed too.
    expect(fonts?.has(PDFName.of('Helvetica'))).toBe(true);
  });
});

describe('editable dropdown', () => {
  const editable = () =>
    build((d, p) => {
      const dd = d.getForm().createDropdown('city');
      dd.addOptions(['Berlin']);
      dd.enableEditing();
      dd.addToPage(p, { x: 10, y: 10, width: 120, height: 20 });
    });

  it('checks typed text for characters and length', async () => {
    const file = await editable();
    const info = await read(file);
    expect(byName(info, 'city').editable).toBe(true);
    expect(checkValue(byName(info, 'city'), ['漢'])).toMatchObject({ kind: 'chars' });
    expect(checkValue(byName(info, 'city'), ['x'.repeat(100_001)])).toMatchObject({ kind: 'length' });
    expect(checkValue(byName(info, 'city'), ['Київ'])).toBeNull();
    await expect(fill(file, { city: ['漢'] }, info)).rejects.toMatchObject({ kind: 'pdf_form_chars' });
    const ok = await fill(file, { city: ['Köln'] }, info);
    expect(byName(await read(new Blob([ok.files[0].bytes])), 'city').value).toEqual(['Köln']);
  });
});

describe('tooltips', () => {
  it('reads the /TU text of a field', async () => {
    const file = await build((d, p) => {
      const t = d.getForm().createTextField('n');
      t.addToPage(p, { x: 10, y: 10, width: 100, height: 20 });
      t.acroField.dict.set(PDFName.of('TU'), PDFString.of('Your full name'));
    });
    expect(byName(await read(file), 'n').tooltip).toBe('Your full name');
  });
});

describe('dropAnnots', () => {
  it('removes child widgets left by flatten but keeps links, also direct dictionaries', async () => {
    const file = await build((d, p) => {
      sampleForm(d, p);
      const link = d.context.register(d.context.obj({ Type: PDFName.of('Annot'), Subtype: PDFName.of('Link'), Rect: [0, 0, 50, 10], Border: [0, 0, 0] }) as PDFDict);
      p.node.addAnnot(link);
      const annots = p.node.lookup(PDFName.of('Annots'), PDFArray);
      annots.push(d.context.obj({ Type: PDFName.of('Annot'), Subtype: PDFName.of('Link'), Rect: [0, 20, 50, 30] }));
    });
    const out = await fill(file, { size: 'large' }, await read(file), true);
    const doc = await PDFDocument.load(out.files[0].bytes);
    const annots = doc.getPage(0).node.lookup(PDFName.of('Annots'), PDFArray);
    const kinds = Array.from({ length: annots.size() }, (_, i) => annots.lookup(i, PDFDict).get(PDFName.of('Subtype'))?.toString());
    expect(kinds).toEqual(['/Link', '/Link']);
  });

  it('removes a direct widget dictionary', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const widget = doc.context.obj({ Subtype: PDFName.of('Widget') }) as PDFDict;
    const link = doc.context.obj({ Subtype: PDFName.of('Link') }) as PDFDict;
    page.node.set(PDFName.of('Annots'), doc.context.obj([widget, link]));
    dropAnnots(doc, new Set([widget]));
    expect(page.node.lookup(PDFName.of('Annots'), PDFArray).size()).toBe(1);
  });
});

describe('form model', () => {
  it('finds unencodable characters once each', () => {
    expect(unencodableChars('abc é € ж ж 😀', false)).toEqual(['😀']);
    expect(unencodableChars('a\nb', false)).toEqual(['\n']);
    expect(unencodableChars('a\nb', true)).toEqual([]);
  });
  it('checks length and options', () => {
    const base = { id: 0, name: 'x', kind: 'text', page: 1, readOnly: false, value: '', options: [], multiline: false, password: false, maxLength: 3, multiSelect: false, editable: false } satisfies FormFieldInfo as FormFieldInfo;
    expect(checkValue(base, 'abcd')).toEqual({ kind: 'length', max: 3 });
    expect(checkValue(base, 'abc')).toBeNull();
    expect(checkValue({ ...base, kind: 'radio', options: ['a'] }, 'b')).toEqual({ kind: 'option' });
    expect(checkValue({ ...base, readOnly: true }, 'toolong')).toBeNull();
  });
});

const WORDS = ['Zażółć gęślą jaźń ŁÓDŹ', 'Щастя єднає їжака ґречно', 'Größe Übung', '¿Qué señal?', 'Cœur façade', 'Ação', 'Perché', 'Yağız şoför İIıi ĞÜŞÇ', 'Ταχίστη αλώπηξ', 'Tiếng Việt', 'ő ű ș ț'];

describe('characters', () => {
  it('takes the letters of all our languages, Greek and Vietnamese', () => {
    for (const w of WORDS) expect([w, unencodableChars(w, false)]).toEqual([w, []]);
    expect(unencodableChars('Їжак'.normalize('NFD'), false)).toEqual([]);
  });
  it('refuses right-to-left and Asian scripts, emoji and invisible characters', () => {
    for (const ch of ['ש', 'س', '漢', 'あ', '한', 'ა', 'ա', '😀', '\t', '\u200b', '\u200f', '\ufeff']) expect([ch, unencodableChars(ch, true)]).toEqual([ch, [ch]]);
    expect(describeChars(['\u200b', '\t', '漢'])).toBe('U+200B, U+0009, 漢');
  });
  it('knows the letters of the font file', async () => {
    const font = fontkit.create(await loadFont(`${fontsUrl}LiberationSans-Regular.ttf`)) as unknown as { characterSet: number[]; hasGlyphForCodePoint(cp: number): boolean };
    const inFont = new Set(font.characterSet);
    const missing = Array.from({ length: 0x10000 }, (_, cp) => cp).filter((cp) => !isWinAnsi(cp) && canFill(cp) && !(inFont.has(cp) && font.hasGlyphForCodePoint(cp)));
    expect(missing).toEqual([]);
    const refused = font.characterSet.filter((cp) => !canFill(cp)).map((cp) => String.fromCodePoint(cp));
    expect(refused.filter((ch) => !/\p{Script=Hebrew}|\p{C}|\p{Default_Ignorable_Code_Point}|\ufffc/u.test(ch))).toEqual([]);
  });
  it('checks the options of the PDF too, before saving', () => {
    const base = { id: 0, name: 'x', page: 1, readOnly: false, value: [], multiline: false, password: false, maxLength: 0, multiSelect: false, editable: false };
    expect(checkValue({ ...base, kind: 'list', options: ['Львів', '漢'] }, ['Львів'])).toEqual({ kind: 'chars', chars: ['漢'] });
    expect(checkValue({ ...base, kind: 'dropdown', options: ['Львів', '漢'] }, ['Львів'])).toBeNull();
    expect(checkValue({ ...base, kind: 'dropdown', options: ['a\tb'] }, ['a\tb'])).toBeNull();
    expect(addsFont({ ...base, kind: 'list', options: ['Львів', 'Rome'] }, ['Rome'])).toBe(true);
    expect(addsFont({ ...base, kind: 'text', options: [] }, 'Café')).toBe(false);
    expect(addsFont({ ...base, kind: 'text', options: [], password: true }, 'Пароль')).toBe(false);
  });
});

/** What a field shows: the font in use, the drawing and, for Liberation, the text found back through /ToUnicode. */
async function shown(bytes: Uint8Array, name: string) {
  const doc = await PDFDocument.load(bytes);
  const field = doc.getForm().getField(name);
  const drawing = field.acroField.getWidgets()[0].getAppearances()!.normal as PDFRawStream;
  const content = new TextDecoder('latin1').decode(decodePDFRawStream(drawing).decode());
  const fonts = drawing.dict.lookup(PDFName.of('Resources'), PDFDict).lookup(PDFName.of('Font'), PDFDict);
  const key = fonts.keys()[0];
  const font = fonts.lookup(key, PDFDict);
  const cmap = font.lookup(PDFName.of('ToUnicode'));
  const letters = new Map<string, string>();
  const map = cmap instanceof PDFRawStream ? new TextDecoder().decode(decodePDFRawStream(cmap).decode()) : '';
  for (const m of map.matchAll(/^<(\w{4})> <(\w*)>$/gm)) letters.set(m[1].toLowerCase(), String.fromCharCode(...m[2].match(/.{4}/g)!.map((x) => parseInt(x, 16))));
  const text = content.split('\n').filter((l) => /T[jJ]$/.test(l)).map((l) => [...l.matchAll(/<([^>]*)>/g)].map(([, hex]) => (letters.size ? hex.match(/.{4}/g) ?? [] : hex.match(/../g) ?? []).map((c) => letters.get(c.toLowerCase()) ?? String.fromCharCode(parseInt(c, 16))).join('')).join(''));
  const da = field.acroField.getWidgets()[0].getDefaultAppearance() ?? field.acroField.getDefaultAppearance() ?? '';
  return { doc, content, key: key.decodeText(), ref: fonts.get(key), map, text, da, acro: doc.getForm().acroForm.dict };
}
const formFontsOf = (acro: PDFDict) => acro.lookup(PDFName.of('DR'), PDFDict).lookup(PDFName.of('Font'), PDFDict);
const NEED = PDFName.of('NeedAppearances');
const blobOf = (out: { files: { bytes: Uint8Array<ArrayBuffer> }[] }) => new Blob([out.files[0].bytes]);

describe('letters beyond Western European', () => {
  it('fills every kind of field, with one font under one name', async () => {
    const file = await build((d, p) => {
      sampleForm(d, p);
      d.getForm().getTextField('note').setFontSize(10);
      for (const [name, options] of [['місто', ['Київ', 'Łódź']], ['list2', ['Львів', 'Rome', 'Gdańsk']]] as const) {
        const f = name === 'list2' ? d.getForm().createOptionList(name) : d.getForm().createDropdown(name);
        f.addOptions(name === 'list2' ? ['x'] : ['x']);
        f.addToPage(p, { x: 200, y: name === 'list2' ? 200 : 300, width: 100, height: 60 });
        f.setFontSize(10);
        f.acroField.setOptions(options.map((o) => ({ value: PDFHexString.fromText(o), display: PDFHexString.fromText(o) })));
      }
    }, 1, true);
    const load = vi.fn(loadFont);
    const vals = { name: 'Їжак ґречний', note: 'Zażółć\nΤαχίστη', code: 'ЖЩЇЄ', 'місто': ['Київ'], list2: ['Львів'], country: ['Poland'] };
    const out = await fill(file, vals, await read(file), false, load);
    expect(load).toHaveBeenCalledTimes(1);
    const back = await read(blobOf(out));
    for (const [n, v] of Object.entries(vals)) expect(byName(back, n).value).toEqual(v);
    const name = await shown(out.files[0].bytes, 'name');
    expect(name.text).toEqual(['Їжак ґречний']);
    expect(name.key).toBe('MorphSans');
    expect(name.da).toMatch(/\/MorphSans \d+ Tf/);
    expect(formFontsOf(name.acro).get(PDFName.of('MorphSans'))).toBe(name.ref);
    expect(name.acro.has(NEED)).toBe(false);
    expect((await shown(out.files[0].bytes, 'note')).text).toEqual(['Zażółć', 'Ταχίστη']);
    expect((await shown(out.files[0].bytes, 'list2')).text).toEqual(['Львів', 'Rome', 'Gdańsk']);
    expect((await shown(out.files[0].bytes, 'місто')).text).toEqual(['Київ']);
    expect((await shown(out.files[0].bytes, 'country')).key).toBe('Helvetica');
    expect(out.files[0].bytes.length - file.size).toBeLessThan(300_000);
  });

  it('writes the letters of the font in blocks of 100', async () => {
    const file = await build(sampleForm);
    const out = await fill(file, { name: 'Ж' }, await read(file));
    const { map } = await shown(out.files[0].bytes, 'name');
    const counts = [...map.matchAll(/^(\d+) beginbfchar\n([^]*?)\nendbfchar$/gm)].map((m) => [Number(m[1]), m[2].split('\n').length]);
    expect(counts.length).toBeGreaterThan(20);
    for (const [said, there] of counts) { expect(said).toBe(there); expect(said).toBeLessThanOrEqual(100); }
    expect(inBlocks('1 beginbfchar\n<01> <02>\nendbfchar\nend')).toBe('1 beginbfchar\n<01> <02>\nendbfchar\nend');
  });

  it('never loads the font for Western European text, and keeps such forms as they were', async () => {
    const file = await build(sampleForm);
    const load = vi.fn(loadFont);
    const out = await fill(file, { name: 'Café €' }, await read(file), false, load);
    expect(load).not.toHaveBeenCalled();
    expect((await shown(out.files[0].bytes, 'name')).acro.lookup(NEED)).toBe(PDFBool.True);
  });

  it('saves nothing when the font cannot be loaded', async () => {
    const file = await build(sampleForm);
    const offline = async () => { throw new ToolError('The fonts for the PDF could not be loaded.', 'assets'); };
    await expect(fill(file, { name: 'Ж' }, await read(file), false, offline)).rejects.toMatchObject({ kind: 'assets' });
  });

  it('puts only the letters used into a flattened form', async () => {
    const file = await build(sampleForm);
    const out = await fill(file, { name: 'Їжак', note: 'Łódź' }, await read(file), true);
    expect(out.files[0].bytes.length).toBeLessThan(40_000);
    expect(await fieldNames(out.files[0].bytes)).toEqual([]);
  });

  it('draws an old value without a drawing when flattening', async () => {
    const file = await build((d, p) => {
      sampleForm(d, p);
      d.getForm().getTextField('note').acroField.dict.set(PDFName.of('V'), PDFHexString.fromText('Привіт'));
      d.getForm().getTextField('note').acroField.getWidgets()[0].dict.delete(PDFName.of('AP'));
    }, 1, true);
    const out = await fill(file, { name: 'Ada' }, await read(file), true);
    expect(new TextDecoder('latin1').decode(out.files[0].bytes)).toContain('LiberationSans');
  });

  it('does not take the name of a font in the form, and repairs a broken /DR', async () => {
    const taken = await build((d, p) => {
      sampleForm(d, p);
      d.getForm().acroForm.dict.set(PDFName.of('DR'), d.context.obj({ Font: { MorphSans: d.embedStandardFont(StandardFonts.Courier).ref } }));
    }, 1, true);
    const a = await shown((await fill(taken, { name: 'Ж' }, await read(taken))).files[0].bytes, 'name');
    expect(a.key).toBe('MorphSans2');
    expect(a.da).toContain('/MorphSans2 ');
    expect(formFontsOf(a.acro).lookup(PDFName.of('MorphSans'), PDFDict).get(PDFName.of('BaseFont'))?.toString()).toBe('/Courier');
    for (const dr of [undefined, PDFString.of('x')]) {
      const broken = await build((d, p) => {
        sampleForm(d, p);
        if (dr) d.getForm().acroForm.dict.set(PDFName.of('DR'), dr);
        else d.getForm().acroForm.dict.delete(PDFName.of('DR'));
      }, 1, true);
      const b = await shown((await fill(broken, { name: 'Ж' }, await read(broken))).files[0].bytes, 'name');
      expect(formFontsOf(b.acro).has(PDFName.of('MorphSans'))).toBe(true);
    }
  });

  it('can be filled again, and stays without the viewer drawing the fields', async () => {
    const file = await build(sampleForm);
    const first = blobOf(await fill(file, { name: 'Їжак' }, await read(file)));
    const second = await fill(first, { note: 'Western' }, await read(first));
    const name = await shown(second.files[0].bytes, 'name');
    expect(name.text).toEqual(['Їжак']);
    expect(name.acro.has(NEED)).toBe(false);
    const third = await fill(blobOf(second), { name: 'Ґудзик' }, await read(blobOf(second)));
    expect((await shown(third.files[0].bytes, 'name')).text).toEqual(['Ґудзик']);
  });

  it('puts accents without a letter of their own above their letter, and keeps the value as typed', async () => {
    const file = await build(sampleForm);
    const typed = 'за\u0301мок e\u0301';
    const out = await fill(file, { name: typed }, await read(file));
    expect(byName(await read(blobOf(out)), 'name').value).toBe(typed);
    const { content, text } = await shown(out.files[0].bytes, 'name');
    expect(content).toMatch(/\] TJ/);
    expect(text.join('')).toBe('за\u0301мок é');
  });

  it('draws a password as stars while the form stays editable', async () => {
    const file = await build((d, p) => {
      const t = d.getForm().createTextField('pw');
      t.enablePassword();
      t.addToPage(p, { x: 10, y: 10, width: 100, height: 20 });
    });
    const out = await fill(file, { pw: 'Таємниця' }, await read(file));
    expect((await shown(out.files[0].bytes, 'pw')).text).toEqual(['********']);
  });
});

describe('forms whose fields the viewer should draw', () => {
  const file = (old: string, setup?: (d: PDFDocument) => void) => build((d, p) => {
    sampleForm(d, p);
    const form = d.getForm();
    form.getTextField('note').setText('current');
    form.getTextField('note').updateAppearances(d.embedStandardFont(StandardFonts.TimesRoman));
    form.getTextField('code').updateAppearances(d.embedStandardFont(StandardFonts.TimesRoman)); // an empty drawing, and then a value
    form.getTextField('code').acroField.dict.set(PDFName.of('V'), PDFHexString.fromText(old));
    form.acroForm.dict.set(NEED, PDFBool.True);
    setup?.(d);
  }, 1, true);

  it('draws what is not up to date, leaves the rest, and turns the setting off', async () => {
    const f = await file('Їжа');
    const out = (await fill(f, { name: 'Ж' }, await read(f))).files[0].bytes;
    const old = await shown(out, 'code');
    expect(old.text).toEqual(['Їжа']);
    expect(old.acro.has(NEED)).toBe(false);
    expect((await shown(out, 'note')).key).toBe('Times-Roman');
  });
  it('shows the value, and not the old drawing, when flattened', async () => {
    const f = await file('Їжа');
    const out = (await fill(f, { name: 'Ada' }, await read(f), true)).files[0].bytes;
    expect(new TextDecoder('latin1').decode(out)).toContain('LiberationSans');
    const old = await file('שלום');
    await expect(fill(old, { name: 'Ada' }, await read(old), true)).rejects.toMatchObject({ kind: 'pdf_form_save', detail: 'code' });
  });
  it('keeps the setting when a value without a drawing cannot be drawn', async () => {
    const f = await file('שלום');
    const out = (await fill(f, { name: 'Ж' }, await read(f))).files[0].bytes;
    expect((await shown(out, 'name')).acro.lookup(NEED)).toBe(PDFBool.True);
  });
  it('leaves a value alone that a script shows in another way', async () => {
    const f = await file('7', (d) => {
      const note = d.getForm().getTextField('note');
      note.acroField.dict.set(PDFName.of('V'), PDFString.of('1234.5'));
      note.acroField.dict.set(PDFName.of('AA'), d.context.obj({ F: {} }));
    });
    const out = (await fill(f, { name: 'Ж' }, await read(f))).files[0].bytes;
    expect((await shown(out, 'note')).text).toEqual(['current']);
  });
  it('does not keep the old text of an empty value, even with a script', async () => {
    const f = await file('7', (d) => {
      const note = d.getForm().getTextField('note');
      note.acroField.dict.delete(PDFName.of('V'));
      note.acroField.dict.set(PDFName.of('AA'), d.context.obj({ F: {} }));
    });
    const out = (await fill(f, { name: 'Ж' }, await read(f))).files[0].bytes;
    expect((await shown(out, 'note')).text.join('')).toBe('');
  });
  it('marks the chosen option of a list, although its text is the same', async () => {
    const f = await file('7', (d) => {
      const list = d.getForm().getOptionList('tags');
      list.setFontSize(10);
      list.select('a');
      list.updateAppearances(d.embedStandardFont(StandardFonts.Helvetica));
      list.acroField.dict.set(PDFName.of('V'), PDFString.of('c'));
    });
    const mark = async (bytes: Uint8Array) => {
      const { content } = await shown(bytes, 'tags');
      return /0\.6 \S+ \S+ rg\n[^]*?1 0 0 1 \S+ (\S+) cm/.exec(content)![1];
    };
    const before = await mark(new Uint8Array(await f.arrayBuffer()));
    const out = (await fill(f, { name: 'Ж' }, await read(f))).files[0].bytes;
    expect(Number(await mark(out))).toBeLessThan(Number(before));
  });
});

describe('drawing', () => {
  const one = async (text: string, setup: (t: ReturnType<ReturnType<PDFDocument['getForm']>['createTextField']>) => void, size?: number, rotate = 0) => {
    const file = await build((d, p) => {
      const t = d.getForm().createTextField('t');
      t.enableMultiline();
      t.addToPage(p, { x: 10, y: 10, width: 200, height: 100, borderWidth: 0, rotate: degrees(rotate) });
      t.setFontSize(size ?? 0);
      setup(t);
    }, 1, true);
    const t0 = performance.now();
    const out = await fill(file, { t: text }, await read(file));
    return { ...(await shown(out.files[0].bytes, 't')), ms: performance.now() - t0, bytes: out.files[0].bytes };
  };
  const places = (content: string) => [...content.matchAll(/^1 0 0 1 (\S+) (\S+) Tm$/gm)].map((m) => [Number(m[1]), Number(m[2])]);
  const usedSize = (content: string) => Number(/ (\S+) Tf/.exec(content)![1]);

  it.each(['Western words and more ', 'Українські слова та ще '])('breaks 100,000 characters quickly, with every line inside the field: %s', async (words) => {
    const text = words.repeat(5000).slice(0, 99_999).trim();
    for (const size of [10, undefined]) {
      const r = await one(text, () => undefined, size);
      expect(r.text.join(' ') === text).toBe(true); // not `toBe(text)`: a failure would print it all
      expect(r.ms).toBeLessThan(10_000);
      const font: PDFFont = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
      if (words.startsWith('W')) for (const line of r.text) expect(font.widthOfTextAtSize(line, usedSize(r.content))).toBeLessThanOrEqual(200);
    }
  }, 60_000);

  it('picks an automatic size that fits, and leaves it automatic in the file', async () => {
    const short = await one('Короткий текст', () => undefined);
    const long = await one('Довгий текст '.repeat(20).trim(), () => undefined);
    expect(usedSize(short.content)).toBeGreaterThan(usedSize(long.content));
    expect(usedSize(long.content)).toBeGreaterThan(8);
    expect(Math.min(...places(long.content).map(([, y]) => y))).toBeGreaterThanOrEqual(0);
    expect(long.da).toContain(' 0 Tf');
    const line = await one('Довгий текст '.repeat(4), (t) => t.disableMultiline());
    expect(usedSize(line.content)).toBeLessThan(10);
  });

  it('keeps empty lines and cuts words wider than the field', async () => {
    const r = await one(`а\r\n\r\n${'Ж'.repeat(50)}`, () => undefined, 12);
    expect(r.text.slice(0, 2)).toEqual(['а', '']);
    expect(r.text.length).toBeGreaterThan(4);
    expect(r.text.slice(2).join('')).toBe('Ж'.repeat(50));
  });

  it('aligns to the right, and turns the text of a rotated field', async () => {
    const r = await one('Київ', (t) => { t.disableMultiline(); t.setAlignment(TextAlignment.Right); }, 12);
    expect(places(r.content)[0][0]).toBeGreaterThan(150);
    expect((await one('Київ', () => undefined, 12, 90)).content).toMatch(/^\S+ -?1 -?1 \S+ \S+ \S+ cm$/m);
  });

  it('puts one letter with its accent into each cell of a comb', async () => {
    const r = await one('Жи\u0301Щ', (t) => { t.disableMultiline(); t.setMaxLength(8); t.enableCombing(); }, 12);
    const x = [...new Set(places(r.content).map((p) => p[0]))];
    expect(x).toHaveLength(3);
    expect(x[1] - x[0]).toBeGreaterThan(20);
  });

  it('handles 1,000 fields', async () => {
    const file = await build((d, p) => {
      const form = d.getForm();
      for (let i = 0; i < 1000; i++) form.createTextField(`f${i}`).addToPage(p, { x: (i % 50) * 8, y: Math.floor(i / 50) * 4, width: 8, height: 4 });
    }, 1, true);
    const info = await read(file);
    const t0 = performance.now();
    await fill(file, Object.fromEntries(info.fields.map((f) => [f.name, 'Їжак'])), info);
    expect(performance.now() - t0).toBeLessThan(20_000);
  }, 60_000);
});

const latin1 = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
/** The text drawn on the first page of a flattened form with Helvetica. */
async function printed(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const objects = doc.getPage(0).node.Resources()!.lookupMaybe(PDFName.of('XObject'), PDFDict);
  return (objects?.keys() ?? []).map((k) => new TextDecoder('windows-1252').decode(stringBytes(unpack(objects!.lookup(k) as PDFRawStream))));
}

describe('old values that cannot be drawn', () => {
  /** A form that wants the viewer to draw, with a Hebrew value and one or two places; each place shows a text in Helvetica, or nothing. */
  const hebrew = (shows: (string | null)[], font: 'Helvetica' | 'own' = 'Helvetica') => build((d, p) => {
    sampleForm(d, p);
    const form = d.getForm();
    const old = form.createTextField('old');
    shows.forEach((_, i) => old.addToPage(p, { x: 200, y: 300 - i * 30, width: 100, height: 20 }));
    old.acroField.getWidgets().forEach((w, i) => {
      const text = shows[i];
      if (text === null) { w.dict.delete(PDFName.of('AP')); return; }
      const resources = font === 'own' ? { Font: { F: { Type: 'Font', Subtype: 'Type0', BaseFont: 'X' } } } : { Font: { F: d.embedStandardFont(StandardFonts.Helvetica).ref } };
      w.setNormalAppearance(d.context.register(d.context.stream(`BT /F 9 Tf (${text}) Tj ET`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 100, 20], Resources: resources })));
    });
    old.acroField.dict.set(PDFName.of('V'), PDFHexString.fromText('שלום'));
    form.acroForm.dict.set(NEED, PDFBool.True);
  }, 1, true);

  it.each<[string, (string | null)[], 'Helvetica' | 'own', boolean]>([
    ['an old text', ['John'], 'Helvetica', true],
    ['nothing in one of two places', ['ab', null], 'own', true],
    ['nothing', [null], 'Helvetica', true],
    ['an empty drawing', [''], 'own', true],
    ['letters we cannot read, which may be right', ['ab', 'ab'], 'own', false],
  ])('with %s: the viewer draws or not', async (_name, shows, font, stays) => {
    const file = await hebrew(shows, font);
    const out = (await fill(file, { name: 'Ж' }, await read(file))).files[0].bytes;
    expect((await PDFDocument.load(out)).getForm().acroForm.dict.has(NEED)).toBe(stays);
    // Flattened, the page would show the wrong thing for good, so the field is named instead.
    const flat = fill(file, { name: 'Ada' }, await read(file), true);
    if (stays) await expect(flat).rejects.toMatchObject({ kind: 'pdf_form_save', detail: 'old' });
    else expect(await printed((await flat).files[0].bytes)).toContain('ab');
  });
});

/** Everything in a file as text, with all its streams unpacked. */
async function everything(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  return doc.context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(o).decode()) : o.toString())).join('\n');
}

describe('passwords in a flattened form', () => {
  const withPassword = (setup: (t: ReturnType<ReturnType<PDFDocument['getForm']>['createTextField']>, d: PDFDocument) => void) => build((d, p) => {
    d.getForm().createTextField('name').addToPage(p, { x: 10, y: 50, width: 100, height: 20 });
    const t = d.getForm().createTextField('pw');
    t.enablePassword();
    t.setText('secret');
    t.addToPage(p, { x: 10, y: 10, width: 100, height: 20 }); // pdf-lib draws it in clear
    setup(t, d);
  }, 1, true);

  it.each<[string, Parameters<typeof withPassword>[0]]>([
    ['drawn in clear', () => undefined],
    ['without a drawing', (t) => t.acroField.getWidgets()[0].dict.delete(PDFName.of('AP'))],
    ['with an old drawing, for the viewer to draw', (t, d) => { t.acroField.dict.set(PDFName.of('V'), PDFString.of('secret2')); d.getForm().acroForm.dict.set(NEED, PDFBool.True); }],
    ['that is read-only', (t) => t.enableReadOnly()],
    ['with its value in a group', (t, d) => {
      const group = d.context.obj({ T: PDFString.of('group'), V: d.context.register(PDFString.of('secret')) }) as PDFDict;
      const ref = d.context.register(group);
      const acro = d.getForm().acroForm;
      acro.removeField(t.acroField);
      group.set(PDFName.of('Kids'), d.context.obj([t.ref]));
      t.acroField.dict.set(PDFName.of('Parent'), ref);
      t.acroField.dict.delete(PDFName.of('V'));
      acro.addField(ref);
    }],
  ])('are never printed when they were in the file (%s)', async (_name, setup) => {
    const file = await withPassword(setup);
    const out = (await fill(file, { name: 'Ada' }, await read(file), true)).files[0].bytes;
    const text = (await printed(out)).join('|');
    expect(text).toContain('Ada');
    expect(text).toMatch(/\*{6}/);
    expect(text).not.toContain('secret');
    expect(await everything(out)).not.toMatch(/secret|736563726574|007300650063/i);
  });
  it('are not printed when typed now, and nothing of the old one or the new one is left', async () => {
    const file = await withPassword(() => undefined);
    const out = (await fill(file, { pw: 'typed' }, await read(file), true)).files[0].bytes;
    expect(await printed(out)).toContain('*****');
    expect(await everything(out)).not.toMatch(/secret|736563726574|007300650063|typed|7479706564|007400790070/i);
  });
  it('keep a drawing that something else uses', async () => {
    const file = await withPassword((t, d) => {
      const ref = t.acroField.getWidgets()[0].getNormalAppearance() as PDFRef;
      d.getPage(0).node.newXObject('Shared', ref);
    });
    const out = (await fill(file, { name: 'Ada' }, await read(file), true)).files[0].bytes;
    expect((await printed(out)).some((x) => x.includes('secret'))).toBe(true);
  });
  it('leave the file with the XFA part that was taken out', async () => {
    const file = await withPassword((_t, d) => {
      d.getForm().acroForm.dict.set(PDFName.of('XFA'), d.context.obj([PDFString.of('datasets'), d.context.register(d.context.stream('<pw>xfasecret</pw>'))]));
    });
    expect(await everything((await fill(file, { name: 'Ada' }, await read(file))).files[0].bytes)).not.toContain('xfasecret');
  });
  it('leave what is used only by an object that pdf-lib cannot read, or by the trailer', async () => {
    const file = await withPassword((_t, d) => {
      const glyph = d.context.register(d.context.stream('% glyph of a letter'));
      const id = d.context.register(PDFString.of('id of the file'));
      const font = PDFInvalidObject.of(latin1(`<< /Type /Font /Subtype /Type3 /ItalicAngle --5 /CharProcs << /a ${glyph.objectNumber}\n0 R>> >>`));
      d.getPage(0).node.setFontDictionary(PDFName.of('T3'), d.context.register(font));
      d.context.trailerInfo.ID = id;
    });
    const all = await everything((await fill(file, { name: 'Ada' }, await read(file), true)).files[0].bytes);
    expect(all).toContain('% glyph of a letter');
    expect(all).toContain('id of the file');
  });
  it('leave no copy of the old one when replaced in a form that stays editable', async () => {
    const group = (sibling: boolean) => withPassword((t, d) => {
      const g = d.context.obj({ T: PDFString.of('group'), V: PDFString.of('secret'), DV: PDFString.of('secret') }) as PDFDict;
      const ref = d.context.register(g);
      const acro = d.getForm().acroForm;
      acro.removeField(t.acroField);
      const kids = [t.ref];
      if (sibling) kids.push(d.context.register(d.context.obj({ FT: 'Tx', T: PDFString.of('other'), Parent: ref }) as PDFDict));
      g.set(PDFName.of('Kids'), d.context.obj(kids));
      t.acroField.dict.set(PDFName.of('Parent'), ref);
      t.acroField.dict.delete(PDFName.of('V'));
      t.acroField.dict.set(PDFName.of('DV'), d.context.register(PDFString.of('secret')));
      t.acroField.dict.set(PDFName.of('RV'), PDFString.of('<p>secret</p>'));
      acro.addField(ref);
    });
    const alone = await group(false);
    const out = (await fill(alone, { 'group.pw': 'new' }, await read(alone))).files[0].bytes;
    expect(await everything(out)).not.toMatch(/secret|736563726574/i);
    expect((await PDFDocument.load(out)).getForm().getTextField('group.pw').getText()).toBe('new');
    const shared = await group(true);
    const kept = await PDFDocument.load((await fill(shared, { 'group.pw': 'new' }, await read(shared))).files[0].bytes);
    expect(kept.getForm().getTextField('group.other').getText()).toBe('secret');
  });
  it('are not given to the page, and stay as they are when untouched', async () => {
    const file = await withPassword(() => undefined);
    const info = await read(file);
    expect(byName(info, 'pw')).toMatchObject({ value: '', stored: true, password: true });
    expect(JSON.stringify(info)).not.toContain('secret');
    const value = async (vals: Record<string, FormValue>) => (await PDFDocument.load((await fill(file, vals, info)).files[0].bytes)).getForm().getTextField('pw').getText();
    expect(await value({ name: 'Ada' })).toBe('secret');
    expect(await value({ name: 'Ada', pw: '' })).toBe('secret');
    expect(await value({ pw: 'new' })).toBe('new');
  });
});

describe('long values', () => {
  it('are read in parts, in both ways of writing them', () => {
    const text = 'Їжак 😀 '.repeat(50_000);
    const utf16 = PDFHexString.fromText(text);
    expect(utf16.decodeText() === text).toBe(true);
    expect(decodeLong(PDFHexString.fromText('a😀Ж').asBytes())).toBe('a😀Ж');
    expect(decodeLong(Uint8Array.of(0xff, 0xfe, 0x16, 0x04))).toBe('Ж');
    expect(decodeLong(Uint8Array.of(0x41, 0xa0))).toBe('A€');
    expect(PDFString.of('x'.repeat(400_000)).decodeText().length).toBe(400_000);
  });
  it('of a file can be read and filled, also in a dropdown that takes text', async () => {
    const long = 'слово '.repeat(60_000).trim();
    const file = await build((d, p) => {
      sampleForm(d, p);
      d.getForm().getTextField('note').acroField.dict.set(PDFName.of('V'), PDFHexString.fromText(long));
      d.getForm().getDropdown('country').enableEditing();
    }, 1, true);
    const info = await read(file);
    expect((byName(info, 'note').value as string).length).toBe(long.length);
    const typed = 'слово '.repeat(16_000).trim();
    const out = await fill(file, { country: [typed] }, info);
    expect((byName(await read(blobOf(out)), 'country').value as string[])[0] === typed).toBe(true);
  });
});

describe('reading what a field shows', () => {
  const texts = (content: string) => new TextDecoder('windows-1252').decode(stringBytes(latin1(content)));
  it('finds the strings, with escapes, brackets and hexadecimal', () => {
    expect(texts('(a\\(b\\)(c)) Tj <41 4> Tj [(x) -20 (y)] TJ')).toBe('a(b)(c)A@xy');
    expect(texts('/Span << /ActualText (no) >> BDC (yes) Tj')).toBe('yes');
    expect(texts('(one\\\ntwo)')).toBe('onetwo');
  });
  it('reads octal codes as the letters of Windows', () => {
    expect(texts('(\\200 \\2223 \\101)')).toBe('€ ’3 A');
  });
  it('goes through broken content once', () => {
    const t0 = performance.now();
    stringBytes(latin1('('.repeat(500_000)));
    stringBytes(latin1('<'.repeat(500_001)));
    stringBytes(latin1('(\\'.repeat(250_000)));
    expect(performance.now() - t0).toBeLessThan(1000);
  });
  it('gives up on a drawing that gets too big, and reads a shared one once', async () => {
    const doc = await PDFDocument.create();
    const bomb = doc.context.flateStream(new Uint8Array(20_000_000));
    expect(bomb.getContentsSize()).toBeLessThan(100_000);
    const raw = PDFRawStream.of(bomb.dict, bomb.getContents());
    expect(() => unpack(raw)).toThrow('Too much');
    const twice = PDFRawStream.of(doc.context.obj({ Filter: ['FlateDecode', 'FlateDecode'] }) as PDFDict, bomb.getContents());
    expect(() => unpack(twice)).toThrow('Too much');

    const page = doc.addPage();
    const drawing = PDFRawStream.of(doc.context.obj({}) as PDFDict, latin1('(ab c) Tj'));
    const look = vi.spyOn(drawing.dict, 'lookup');
    const ref = doc.context.register(drawing);
    const reader = new ShownReader();
    for (const name of ['a', 'b', 'c']) {
      const f = doc.getForm().createTextField(name);
      f.addToPage(page);
      f.acroField.getWidgets()[0].setNormalAppearance(ref);
      expect(reader.of(f)).toEqual([{ text: 'abc', readable: true }]);
      expect(look.mock.calls.filter(([k]) => (k as PDFName) === PDFName.of('Filter')).length).toBeLessThanOrEqual(2);
    }
  });
});

describe('the budget for reading drawings', () => {
  it('is for the whole form; what comes after it cannot be read', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const reader = new ShownReader(25);
    const seen = ['a', 'b', 'c'].map((name) => {
      const f = doc.getForm().createTextField(name);
      f.addToPage(page);
      f.acroField.getWidgets()[0].setNormalAppearance(doc.context.register(PDFRawStream.of(doc.context.obj({}) as PDFDict, latin1('(abcdefg) Tj'))));
      return reader.of(f)[0].readable;
    });
    expect(seen).toEqual([true, true, false]);
  });
});

describe('places without a drawing, when flattening', () => {
  it('get one if they are on a page; what is on no page is left out, whatever its value', async () => {
    const file = await build((d, p) => {
      sampleForm(d, p);
      const form = d.getForm();
      const twice = form.createTextField('twice');
      twice.setText('two');
      twice.addToPage(p, { x: 200, y: 300, width: 100, height: 20 });
      twice.addToPage(p, { x: 200, y: 260, width: 100, height: 20 });
      twice.acroField.getWidgets()[1].dict.delete(PDFName.of('AP'));
      form.acroForm.addField(d.context.register(d.context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Tx', T: PDFString.of('ghost'), V: PDFHexString.fromText('שלום'), Rect: [0, 0, 10, 10] })));
    }, 1, true);
    const out = (await fill(file, { name: 'Ada' }, await read(file), true)).files[0].bytes;
    expect((await printed(out)).filter((t) => t === 'two')).toHaveLength(2);
    expect(await fieldNames(out)).toEqual([]);
  });
});

describe('tick boxes without a look for "off"', () => {
  const boxes = (value: string) => build((d, p) => {
    sampleForm(d, p);
    const form = d.getForm();
    const own = (n: string) => d.context.register(d.context.stream(`% ${n}`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 16, 16] }));
    form.getCheckBox('agree').acroField.getWidgets()[0].dict.set(PDFName.of('AP'), d.context.obj({ N: { Yes: own('own tick') } }));
    form.getRadioGroup('size').acroField.getWidgets().forEach((w) => {
      const on = w.getOnValue()!;
      w.dict.set(PDFName.of('AP'), d.context.obj({ N: { [on.decodeText()]: own(`own dot ${on.decodeText()}`) } }));
    });
    if (value) form.getRadioGroup('size').acroField.dict.set(PDFName.of('V'), form.getRadioGroup('size').acroField.getWidgets()[1].getOnValue()!);
    form.acroForm.dict.set(NEED, PDFBool.True);
  }, 1, true);
  it('keep their own look', async () => {
    const file = await boxes('');
    const doc = await PDFDocument.load((await fill(file, { name: 'Ж' }, await read(file))).files[0].bytes);
    const normal = doc.getForm().getCheckBox('agree').acroField.getWidgets()[0].getAppearances()!.normal as PDFDict;
    expect(normal.keys().map(String)).toEqual(['/Yes']);
  });
  it('stay empty when flattened, and the chosen one of a group is kept', async () => {
    const file = await boxes('large');
    const doc = await PDFDocument.load((await fill(file, { name: 'Ada' }, await read(file), true)).files[0].bytes);
    const objects = doc.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict);
    const drawn = objects.keys().map((k) => new TextDecoder('latin1').decode(unpack(objects.lookup(k) as PDFRawStream)));
    expect(drawn.filter((c) => c.includes('own'))).toHaveLength(1);
    expect(drawn.some((c) => c.includes('own dot'))).toBe(true);
    expect(doc.getForm().getFields()).toHaveLength(0);
  });
});

describe('a tick box whose value names none of its looks, when flattened', () => {
  const box = (value: string | null, state: string | null) => build((d, p) => {
    sampleForm(d, p);
    const { dict } = d.getForm().getCheckBox('agree').acroField;
    const look = (n: string) => d.context.register(d.context.stream(`% look ${n}`, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 16, 16] }));
    const w = d.getForm().getCheckBox('agree').acroField.getWidgets()[0].dict;
    w.set(PDFName.of('AP'), d.context.obj({ N: { On: look('on'), Off: look('off') } }));
    if (value) dict.set(PDFName.of('V'), PDFName.of(value)); else dict.delete(PDFName.of('V'));
    if (state) w.set(PDFName.of('AS'), PDFName.of(state)); else w.delete(PDFName.of('AS'));
  }, 1, true);
  const look = async (file: Blob) => {
    const doc = await PDFDocument.load((await fill(file, { name: 'Ada' }, await read(file), true)).files[0].bytes);
    const objects = doc.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict);
    return objects.keys().map((k) => new TextDecoder('latin1').decode(unpack(objects.lookup(k) as PDFRawStream))).find((c) => c.startsWith('% look'));
  };
  it.each<[string | null, string | null, string]>([
    ['Yes', 'On', 'on'], ['Yes', 'Off', 'off'], [null, 'On', 'on'], [null, null, 'off'], ['On', 'Off', 'on'], ['Off', null, 'off'],
  ])('shows for /V %s and /AS %s the look "%s"', async (value, state, want) => {
    expect(await look(await box(value, state))).toBe(`% look ${want}`);
  });
  it.each([['Yes', null], ['Yes', 'Other']])('names the field when nothing tells its look (/V %s, /AS %s)', async (value, state) => {
    await expect(look(await box(value, state))).rejects.toMatchObject({ kind: 'pdf_form_save', detail: 'agree' });
  });
});

describe('odd default appearances', () => {
  it('do not take a word like "constructor" for a font', async () => {
    const file = await build((d, p) => {
      sampleForm(d, p);
      d.getForm().getCheckBox('agree').acroField.setDefaultAppearance('/constructor 0 Tf /__proto__ 0 Tf 0 g');
    }, 1, true);
    const out = await fill(file, { agree: true }, await read(file));
    expect(byName(await read(blobOf(out)), 'agree').value).toBe(true);
  });
  it('with a tiny font size are drawn quickly and in a size that can be seen', async () => {
    const file = await build((d, p) => {
      sampleForm(d, p);
      d.getForm().getTextField('note').acroField.getWidgets()[0].setDefaultAppearance('/Helv 0.0001 Tf 0 g');
    }, 1, true);
    const t0 = performance.now();
    const out = await fill(file, { note: 'ab '.repeat(33_000).trim() }, await read(file));
    expect(performance.now() - t0).toBeLessThan(10_000);
    expect((await shown(out.files[0].bytes, 'note')).content).toMatch(/ 1 Tf/);
  });
});
