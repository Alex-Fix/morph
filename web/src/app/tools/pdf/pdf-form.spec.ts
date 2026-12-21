import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { FormFieldInfo, FormInfo, FormValue, checkValue, unencodableChars } from './pdf-form-model';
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
const fill = (file: Blob, vals: Record<string, FormValue>, info: FormInfo, flatten = false) =>
  runPdf({ op: 'form-fill', file, flatten, values: Object.entries(vals).map(([n, v]) => [byName(info, n).id, v] as [number, FormValue]) });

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
    const err = await fill(file, { name: 'Привіт' }, info).catch((e: unknown) => e as Error & { kind: string; detail?: string });
    expect(err).toMatchObject({ kind: 'pdf_form_chars', message: 'These characters cannot be saved in a PDF form.' });
    expect((err as { detail?: string }).detail).toBeUndefined();
    // Latin-1 letters and the euro sign are fine.
    const ok = await fill(file, { name: 'Zażółć'.replace(/[żółć]/g, 'e') + ' Müller €' }, info);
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
    const out = await runPdf({ op: 'form-fill', file, flatten: false, values: info.fields.filter((_, i) => i % 5 === 0).map((f) => [f.id, `v${f.id}`] as [number, FormValue]) });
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
      t.acroField.dict.set(PDFName.of('V'), PDFHexString.fromText('Привіт'));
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
    expect(checkValue(byName(info, 'city'), ['Привіт'])).toMatchObject({ kind: 'chars' });
    expect(checkValue(byName(info, 'city'), ['x'.repeat(100_001)])).toMatchObject({ kind: 'length' });
    expect(checkValue(byName(info, 'city'), ['Köln'])).toBeNull();
    await expect(fill(file, { city: ['Привіт'] }, info)).rejects.toMatchObject({ kind: 'pdf_form_chars' });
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
    expect(unencodableChars('abc é € ж ж 😀', false)).toEqual(['ж', '😀']);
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

