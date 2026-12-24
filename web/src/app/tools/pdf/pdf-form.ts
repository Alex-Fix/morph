import {
  PDFArray,
  PDFBool,
  PDFButton,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFField,
  PDFForm,
  PDFHexString,
  PDFName,
  PDFObject,
  PDFPage,
  PDFString,
  PDFWidgetAnnotation,
  StandardFonts,
  decodePDFRawStream,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  translate,
  PDFOptionList,
  PDFRef,
  PDFRadioGroup,
  PDFRawStream,
  PDFSignature,
  PDFTextField,
} from 'pdf-lib';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { embedLiberation, useFontkit } from '../../shared/pdf/pdf-fonts';
import { Pen, drawField, fieldText, isTextual, penOf } from './form-draw';
import { canFill, needsLiberation } from './form-chars';
import { FormFieldInfo, FormInfo, FormValue, MAX_FORM_FIELDS, checkValue, isFillable, sameValue } from './pdf-form-model';

const ACRO_FORM = PDFName.of('AcroForm');
const XFA = PDFName.of('XFA');
const NEED_APPEARANCES = PDFName.of('NeedAppearances');

function acroFormDict(doc: PDFDocument): PDFDict | undefined {
  return doc.catalog.lookupMaybe(ACRO_FORM, PDFDict);
}

/** Pages of the widgets: widget dictionary to its 1-based page, read from each page's annotation list (one pass, no searching). */
function widgetPages(doc: PDFDocument): Map<PDFDict, number> {
  const map = new Map<PDFDict, number>();
  doc.getPages().forEach((page, i) => {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots) return;
    for (let j = 0; j < annots.size(); j++) {
      const dict = annots.lookupMaybe(j, PDFDict);
      if (dict && !map.has(dict)) map.set(dict, i + 1);
    }
  });
  return map;
}

function pageOf(field: PDFField, pages: Map<PDFDict, number>): number | null {
  for (const w of field.acroField.getWidgets()) {
    const n = pages.get(w.dict);
    if (n) return n;
  }
  return null;
}

/** The widgets of the given fields, as dictionaries and as the references to them (taken before pdf-lib deletes the objects). */
function widgetsOf(doc: PDFDocument, fields: PDFField[]): Set<PDFObject> {
  const out = new Set<PDFObject>();
  for (const f of fields) {
    try {
      for (const w of f.acroField.getWidgets()) {
        out.add(w.dict);
        const ref = doc.context.getObjectRef(w.dict);
        if (ref) out.add(ref);
      }
    } catch {
      // a field whose widgets cannot be read has none to remove
    }
  }
  return out;
}

/**
 * pdf-lib's flatten only removes widgets that are merged with their field; a widget that is a child of its field stays on the
 * page as an orphan, which viewers show as a dead box. Those leftovers are taken off the pages here. Entries are matched by the
 * widget itself (reference or direct dictionary), so links and other annotations stay.
 */
export function dropAnnots(doc: PDFDocument, widgets: Set<PDFObject>) {
  if (widgets.size === 0) return;
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (!annots) continue;
    for (let j = annots.size() - 1; j >= 0; j--) {
      if (widgets.has(annots.get(j))) annots.remove(j);
    }
  }
}

/** pdf-lib keeps the page and appearance lookups private; they are used to check a widget before it is drawn. */
interface FormInternals {
  findWidgetPage(widget: PDFWidgetAnnotation): PDFPage;
  findWidgetAppearanceRef(field: PDFField, widget: PDFWidgetAnnotation): PDFRef;
}

function internals(form: PDFForm): FormInternals {
  return form as unknown as FormInternals;
}

function hasAppearance(form: PDFForm, field: PDFField): boolean {
  try {
    const x = internals(form);
    for (const w of field.acroField.getWidgets()) {
      x.findWidgetPage(w);
      x.findWidgetAppearanceRef(field, w);
    }
    return true;
  } catch {
    return false;
  }
}

function fieldFailed(field: PDFField): ToolError {
  return new ToolError('A form field could not be saved.', 'pdf_form_save', safeName(field));
}

function tooltipOf(field: PDFField): string | undefined {
  try {
    const tu = field.acroField.dict.lookup(PDFName.of('TU'));
    if (tu instanceof PDFString || tu instanceof PDFHexString) {
      const text = tu.decodeText().trim();
      return text ? text.slice(0, 300) : undefined;
    }
  } catch {
    // an unreadable tooltip is just left out
  }
  return undefined;
}

const TF = /\/([^\s/\[\]()<>]+)\s+[\d.]+\s+Tf/g;
const STANDARD_FONT_FOR: Record<string, StandardFonts> = {
  Helvetica: StandardFonts.Helvetica,
  Helv: StandardFonts.Helvetica,
  ZapfDingbats: StandardFonts.ZapfDingbats,
  ZaDb: StandardFonts.ZapfDingbats,
};

/**
 * A viewer that redraws fields (NeedAppearances) looks the /DA font up in the form's /DR. pdf-lib's own forms and some other
 * tools name Helvetica or ZapfDingbats there without listing them, so the fields would show no text. Those standard fonts are
 * added to /DR when a changed field's default appearance uses them.
 */
function collectDas(changed: PDFField[]): string[] {
  const das: string[] = [];
  for (const f of changed) {
    try {
      const fieldDa = f.acroField.getDefaultAppearance();
      if (fieldDa) das.push(fieldDa);
      for (const w of f.acroField.getWidgets()) {
        const da = w.getDefaultAppearance();
        if (da) das.push(da);
      }
    } catch {
      // no readable /DA: nothing to add for this field
    }
  }
  return das;
}

function dictIn(parent: PDFDict, name: string): PDFDict | undefined {
  try {
    const found = parent.lookup(PDFName.of(name));
    return found instanceof PDFDict ? found : undefined;
  } catch {
    return undefined;
  }
}

/** The fonts of the form (/DR /Font), made when missing or unusable. */
function formFonts(doc: PDFDocument, acro: PDFDict): PDFDict {
  let at = acro;
  for (const name of ['DR', 'Font']) {
    let next = dictIn(at, name);
    if (!next) at.set(PDFName.of(name), (next = doc.context.obj({}) as PDFDict));
    at = next;
  }
  return at;
}

/** Name of our font in the form; a number is added when the form has one already. */
const FONT_NAME = 'MorphSans';

function savedOurFont(acro: PDFDict): boolean {
  const dr = dictIn(acro, 'DR');
  const fonts = dr && dictIn(dr, 'Font');
  return !!fonts && fonts.keys().some((k) => k.decodeText().startsWith(FONT_NAME));
}

function ensureDefaultFonts(doc: PDFDocument, acro: PDFDict, fieldDas: string[]) {
  const das = [...fieldDas];
  const own = acro.lookup(PDFName.of('DA'));
  if (own instanceof PDFString || own instanceof PDFHexString) das.push(own.decodeText());
  const wanted = new Set<string>();
  for (const da of das) for (const m of da.matchAll(TF)) if (STANDARD_FONT_FOR[m[1]]) wanted.add(m[1]);
  if (wanted.size === 0) return;
  const fonts = formFonts(doc, acro);
  const embedded = new Map<StandardFonts, PDFRef>();
  for (const name of wanted) {
    const key = PDFName.of(name);
    if (fonts.lookup(key) instanceof PDFDict) continue;
    const std = STANDARD_FONT_FOR[name];
    let ref = embedded.get(std);
    if (!ref) {
      ref = doc.embedStandardFont(std).ref;
      embedded.set(std, ref);
    }
    fonts.set(key, ref);
  }
}

const STRINGS = /\((?:\\[\s\S]|[^\\()])*\)|<([\da-fA-F\s]*)>/g;

/** The text drawn in each place of a field, as far as it can be read: only fonts with the usual one-byte letters. Null for a place without a drawing. */
function drawnNow(field: PDFField): (string | null)[] {
  return field.acroField.getWidgets().map((w) => {
    try {
      const drawing = w.getAppearances()?.normal;
      if (!(drawing instanceof PDFRawStream) || drawing.contents.length > 100_000) return null;
      const content = new TextDecoder('latin1').decode(decodePDFRawStream(drawing).decode());
      return [...content.matchAll(STRINGS)].map(([all, hex]) => (hex === undefined
        ? all.slice(1, -1).replace(/\\([0-7]{1,3})/g, (_, n) => String.fromCharCode(parseInt(n, 8))).replace(/\\([\s\S])/g, '$1')
        : new TextDecoder('latin1').decode(Uint8Array.from(hex.replace(/\s/g, '').match(/..?/g) ?? [], (x) => parseInt(x.padEnd(2, '0'), 16))))).join('');
    } catch {
      return null;
    }
  });
}

/** A script of the PDF writes the value in another way (an amount, a date), so the drawing differs from the value on purpose. */
const hasFormat = (field: PDFField) => [field.acroField.dict, ...field.acroField.getWidgets().map((w) => w.dict)].some((d) => { const aa = dictIn(d, 'AA'); return !!aa && aa.has(PDFName.of('F')); });

/**
 * Whether a field shows something else than its value, or nothing. Programs that set /NeedAppearances may leave old drawings, because
 * viewers then draw all fields themselves.
 */
function isStale(form: PDFForm, field: PDFField): boolean {
  if (field instanceof PDFSignature) return false;
  if (!isTextual(field)) return !hasAppearance(form, field);
  let drawn: (string | null)[];
  let text: string;
  try {
    drawn = drawnNow(field);
    text = fieldText(field, false).replace(/\s/g, '');
  } catch {
    return false; // a field that cannot be read is left alone
  }
  if (drawn.every((d) => d?.replace(/\s/g, '') === text)) return false;
  return !(drawn.every(Boolean) && hasFormat(field));
}

function describe(field: PDFField, id: number, pages: Map<PDFDict, number>): FormFieldInfo {
  const base: FormFieldInfo = {
    id,
    name: field.getName(),
    kind: 'skipped',
    page: null,
    readOnly: field.isReadOnly(),
    value: '',
    options: [],
    multiline: false,
    password: false,
    maxLength: 0,
    multiSelect: false,
    editable: false,
  };
  try {
    base.page = pageOf(field, pages);
  } catch {
    base.page = null;
  }
  const tip = tooltipOf(field);
  if (tip) base.tooltip = tip;
  if (field instanceof PDFTextField) {
    return { ...base, kind: 'text', value: field.getText() ?? '', multiline: field.isMultiline(), password: field.isPassword(), maxLength: field.getMaxLength() ?? 0 };
  }
  if (field instanceof PDFCheckBox) return { ...base, kind: 'checkbox', value: field.isChecked() };
  if (field instanceof PDFRadioGroup) return { ...base, kind: 'radio', value: field.getSelected() ?? '', options: field.getOptions() };
  if (field instanceof PDFDropdown) return { ...base, kind: 'dropdown', value: field.getSelected(), options: field.getOptions(), editable: field.isEditable(), multiSelect: field.isMultiselect() };
  if (field instanceof PDFOptionList) return { ...base, kind: 'list', value: field.getSelected(), options: field.getOptions(), multiSelect: field.isMultiselect() };
  if (field instanceof PDFSignature) return { ...base, skip: 'signature' };
  if (field instanceof PDFButton) return { ...base, skip: 'button' };
  return { ...base, skip: 'unsupported' };
}

/** Lists the form's fields. Throws a ToolError when there is nothing to fill. */
export function readForm(doc: PDFDocument): FormInfo {
  const acro = acroFormDict(doc);
  const xfa = !!acro?.has(XFA);
  if (!acro) throw new ToolError('This PDF has no form fields to fill.', 'pdf_no_form');
  let fields: PDFField[];
  try {
    fields = doc.getForm().getFields();
  } catch {
    throw new ToolError('The form in this PDF could not be read.', 'pdf_form_invalid');
  }
  if (fields.length === 0) {
    throw new ToolError(xfa ? 'This PDF has an XFA form, which this tool cannot fill. Use the program that made it.' : 'This PDF has no form fields to fill.', xfa ? 'pdf_xfa' : 'pdf_no_form');
  }
  if (fields.length > MAX_FORM_FIELDS) throw new ToolError('This form has too many fields to fill here.', 'pdf_form_big');
  const pages = widgetPages(doc);
  const list = fields.map((f, i) => {
    try {
      return describe(f, i, pages);
    } catch {
      return { id: i, name: safeName(f), kind: 'skipped', skip: 'unsupported', page: null, readOnly: true, value: '', options: [], multiline: false, password: false, maxLength: 0, multiSelect: false, editable: false } as FormFieldInfo;
    }
  });
  return { fields: list, xfa };
}

function safeName(f: PDFField): string {
  try {
    return f.getName();
  } catch {
    return '';
  }
}

function apply(field: PDFField, info: FormFieldInfo, value: FormValue) {
  if (field instanceof PDFTextField) {
    field.setText(value === '' ? undefined : String(value));
  } else if (field instanceof PDFCheckBox) {
    if (value) field.check();
    else field.uncheck();
  } else if (field instanceof PDFRadioGroup) {
    if (value === '' || value === undefined) field.clear();
    else field.select(String(value));
  } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
    const list = Array.isArray(value) ? value : [String(value)];
    if (list.length === 0 || (list.length === 1 && list[0] === '')) field.clear();
    else field.select(info.multiSelect || field instanceof PDFOptionList ? list : list[0]);
  }
}

/**
 * Writes the changed values into the document and, with `flatten`, turns the form into plain page content. Only fields whose value
 * differs from what the file has are touched: only they get new appearances, so an old value in an untouched field cannot block the
 * save or restyle that field. Signature and button fields are never flattened. A field with no usable appearance or page is taken
 * out when flattening, so one odd field does not fail the whole save. Error messages are fixed texts; a field's name (from the PDF,
 * never what the user typed) goes in `detail`.
 *
 * Letters outside WinAnsi are drawn with Liberation Sans (`loadSans`, asked only when needed). A form that stays editable gets the whole
 * font. Viewers that draw the fields again (/NeedAppearances) may lose letters of such a font, so that setting is then taken away, after
 * drawing the fields that relied on it.
 */
export async function fillForm(doc: PDFDocument, values: ReadonlyMap<number, FormValue>, flatten: boolean, loadSans: () => Promise<Uint8Array>): Promise<{ changed: number }> {
  const info = readForm(doc);
  const form = doc.getForm();
  const fields = form.getFields();
  const changedFields: PDFField[] = [];
  let badChars = false;
  for (const [id, value] of values) {
    const f = info.fields[id];
    if (!f || !isFillable(f) || sameValue(f.value, value)) continue;
    const bad = checkValue(f, value);
    if (bad?.kind === 'chars') badChars = true;
    else if (bad) throw new ToolError('A value does not fit its field.', 'pdf_form_value');
  }
  if (badChars) throw new ToolError('These characters cannot be saved in a PDF form.', 'pdf_form_chars');
  for (const [id, value] of values) {
    const f = info.fields[id];
    if (!f || !isFillable(f) || sameValue(f.value, value)) continue;
    try {
      apply(fields[id], f, value);
    } catch {
      throw new ToolError('A value does not fit its field.', 'pdf_form_value');
    }
    changedFields.push(fields[id]);
  }
  const acro = form.acroForm.dict;
  // The viewer's own XFA copy would hide what was filled in the normal fields, so it is left out of the result.
  if (info.xfa) acro.delete(XFA);

  const needsSans = (field: PDFField) => {
    try {
      return isTextual(field) && needsLiberation(fieldText(field, flatten));
    } catch {
      return false; // drawing it fails too, and says so
    }
  };
  const touched = new Set(changedFields);
  const plain = fields.filter((f) => !(f instanceof PDFSignature) && !(f instanceof PDFButton));
  // Whether the saved form has fields drawn with our font, from now or from an earlier save.
  const ours = !flatten && (savedOurFont(acro) || changedFields.some(needsSans));
  const viewerDrew = acro.lookup(NEED_APPEARANCES) === PDFBool.True;
  // Fields the user did not change, but that need a drawing because no viewer will draw them any more.
  const others = (flatten ? plain : fields).filter((f) => !touched.has(f) && ((flatten && !hasAppearance(form, f)) || ((flatten || ours) && viewerDrew && isStale(form, f))));

  let sans: Pen | undefined;
  if ([...changedFields, ...others].some(needsSans)) {
    const bytes = await loadSans();
    await useFontkit(doc);
    const font = await embedLiberation(doc, bytes, !flatten);
    if (!flatten) {
      // Drawings, /DA and /DR must use the same name, so it is set before anything is drawn.
      const fonts = formFonts(doc, acro);
      let name = FONT_NAME;
      for (let i = 2; fonts.has(PDFName.of(name)); i++) name = FONT_NAME + i;
      (font as { name: string }).name = name;
      fonts.set(PDFName.of(name), font.ref);
    }
    sans = penOf(font);
  }
  let helvetica: Pen | undefined;
  const plainPen = () => (helvetica ??= penOf(doc.embedStandardFont(StandardFonts.Helvetica)));
  const refresh = (field: PDFField) => {
    try {
      if (isTextual(field)) {
        const text = fieldText(field, flatten);
        if ([...text].some((ch) => ch !== '\n' && !canFill(ch.codePointAt(0)!))) throw new Error('A character has no glyph.');
        drawField(field, needsLiberation(text) ? sans! : plainPen(), flatten);
      } else if (field instanceof PDFCheckBox || field instanceof PDFRadioGroup) field.updateAppearances();
      else if (field instanceof PDFButton) field.updateAppearances((sans ?? plainPen()).font);
    } catch {
      throw fieldFailed(field);
    }
  };
  // The /DA strings are read before and after drawing, since drawing may rewrite them.
  const drawn = [...changedFields, ...others];
  const dasBefore = collectDas(drawn);
  for (const f of changedFields) refresh(f);
  let viewerDraws = !ours;
  for (const f of others) {
    try {
      refresh(f);
    } catch (e) {
      if (flatten && !hasAppearance(form, f)) throw e;
      // A value we cannot draw (Hebrew, say). If the field shows nothing now, the viewer must go on drawing the fields.
      if (!drawnNow(f).some(Boolean)) viewerDraws = true;
    }
  }

  if (flatten) {
    const widgets = widgetsOf(doc, plain);
    const x = internals(form);
    for (const field of plain) {
      if (!hasAppearance(form, field)) {
        // Nothing visible to keep (no appearance, or no page): take the field out instead of failing.
        try {
          form.acroForm.removeField(field.acroField);
        } catch {
          // already detached
        }
        continue;
      }
      try {
        for (const w of field.acroField.getWidgets()) {
          const page = x.findWidgetPage(w);
          const key = page.node.newXObject('FlatWidget', x.findWidgetAppearanceRef(field, w));
          const r = w.getRectangle();
          page.pushOperators(pushGraphicsState(), translate(r.x, r.y), drawObject(key), popGraphicsState());
        }
        form.removeField(field);
      } catch {
        throw fieldFailed(field);
      }
    }
    dropAnnots(doc, widgets);
  } else {
    ensureDefaultFonts(doc, acro, [...dasBefore, ...collectDas(drawn)]);
    if (viewerDraws) acro.set(NEED_APPEARANCES, PDFBool.True);
    else acro.delete(NEED_APPEARANCES);
  }
  return { changed: changedFields.length };
}
