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
  PDFInvalidObject,
  PDFName,
  PDFObject,
  PDFPage,
  PDFStream,
  PDFString,
  PDFWidgetAnnotation,
  StandardFonts,
  drawObject,
  popGraphicsState,
  pushGraphicsState,
  translate,
  PDFOptionList,
  PDFRef,
  PDFRadioGroup,
  PDFSignature,
  PDFTextField,
} from 'pdf-lib';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { embedLiberation, useFontkit } from '../../shared/pdf/pdf-fonts';
import { Pen, drawField, fieldText, isTextual, penOf } from './form-draw';
import { canFill, needsLiberation } from './form-chars';
import { ShownReader } from './form-shown';
import { allowLongTexts } from './long-text';
import { FormFieldInfo, FormInfo, FormValue, MAX_FORM_FIELDS, checkValue, isFillable, sameValue } from './pdf-form-model';

allowLongTexts();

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

/** A tick box says that it is on, but not which of its looks shows that. */
class UnknownState extends Error {}

/**
 * The drawing of one place of a tick box or radio group. The value of the field says which look to use. If no place has a look of that
 * name, the state of the place itself (/AS) decides, as in viewers. Fails when that does not help either: an empty box could be wrong.
 */
function lookOf(field: PDFCheckBox | PDFRadioGroup, widget: PDFWidgetAnnotation): PDFRef | undefined {
  const off = PDFName.of('Off');
  const looksOf = (w: PDFWidgetAnnotation) => {
    const look = w.getAppearances()?.normal;
    return look instanceof PDFDict ? look : undefined;
  };
  const looks = looksOf(widget);
  if (!looks) {
    const only = widget.getNormalAppearance();
    return only instanceof PDFRef ? only : undefined;
  }
  const pick = (state: PDFName) => {
    const ref = looks.get(state);
    return ref instanceof PDFRef ? ref : undefined;
  };
  const value = field.acroField.V();
  if (value instanceof PDFName && (value === off || field.acroField.getWidgets().some((w) => looksOf(w)?.has(value)))) return pick(value) ?? pick(off);
  const state = widget.getAppearanceState() ?? (value ? undefined : off);
  if (!state || (state !== off && !pick(state))) throw new UnknownState();
  return pick(state);
}

/** The places of a field that are on a page, each with its drawing if it has one. */
function placesOnPages(form: PDFForm, field: PDFField): { widget: PDFWidgetAnnotation; page: PDFPage; drawing: PDFRef | undefined }[] {
  const x = internals(form);
  const out: ReturnType<typeof placesOnPages> = [];
  for (const widget of field.acroField.getWidgets()) {
    let page: PDFPage;
    let drawing: PDFRef | undefined;
    try {
      page = x.findWidgetPage(widget);
    } catch {
      continue;
    }
    try {
      const toggle = field instanceof PDFCheckBox || field instanceof PDFRadioGroup;
      drawing = toggle ? lookOf(field, widget) : x.findWidgetAppearanceRef(field, widget);
    } catch (e) {
      if (e instanceof UnknownState) throw e;
      // nothing to see here
    }
    out.push({ widget, page, drawing });
  }
  return out;
}

/** Whether some place of a field on a page has no drawing. */
function missesDrawing(form: PDFForm, field: PDFField): boolean {
  try {
    return placesOnPages(form, field).some((p) => !p.drawing);
  } catch {
    return false;
  }
}

function isOnPage(form: PDFForm, field: PDFField): boolean {
  try {
    return field.acroField.getWidgets().some((w) => {
      try {
        return !!internals(form).findWidgetPage(w);
      } catch {
        return false;
      }
    });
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
const STANDARD_FONT_FOR = new Map([
  ['Helvetica', StandardFonts.Helvetica],
  ['Helv', StandardFonts.Helvetica],
  ['ZapfDingbats', StandardFonts.ZapfDingbats],
  ['ZaDb', StandardFonts.ZapfDingbats],
]);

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
  const wanted = new Map<string, StandardFonts>();
  for (const da of das) for (const [, name] of da.matchAll(TF)) {
    const std = STANDARD_FONT_FOR.get(name);
    if (std) wanted.set(name, std);
  }
  if (wanted.size === 0) return;
  const fonts = formFonts(doc, acro);
  const embedded = new Map<StandardFonts, PDFRef>();
  for (const [name, std] of wanted) {
    const key = PDFName.of(name);
    if (fonts.lookup(key) instanceof PDFDict) continue;
    let ref = embedded.get(std);
    if (!ref) {
      ref = doc.embedStandardFont(std).ref;
      embedded.set(std, ref);
    }
    fonts.set(key, ref);
  }
}

/** A script of the PDF writes the value in another way (an amount, a date), so the drawing differs from the value on purpose. */
const hasFormat = (field: PDFField) => [field.acroField.dict, ...field.acroField.getWidgets().map((w) => w.dict)].some((d) => { const aa = dictIn(d, 'AA'); return !!aa && aa.has(PDFName.of('F')); });

/** Whether every place of a tick box or button has a look of its own. One without a look for "off" shows nothing then, on purpose. */
function hasLook(field: PDFField): boolean {
  try {
    const looks = field.acroField.getWidgets().map((w) => w.getAppearances()?.normal);
    if (!looks.every((look) => (look instanceof PDFDict ? look.keys().length > 0 : !!look))) return false;
    if (!(field instanceof PDFCheckBox || field instanceof PDFRadioGroup)) return true;
    const off = PDFName.of('Off');
    return field.acroField.getValue() === off || looks.some((look) => !(look instanceof PDFDict) || look.keys().some((key) => key !== off));
  } catch {
    return false;
  }
}

/**
 * Whether a field shows something else than its value, or nothing. Programs that set /NeedAppearances may leave old drawings, because
 * viewers then draw all fields themselves.
 */
function isStale(field: PDFField, reader: ShownReader): boolean {
  if (field instanceof PDFSignature) return false;
  if (!isTextual(field)) return !hasLook(field);
  try {
    const shown = reader.of(field);
    const text = fieldText(field).replace(/\s/g, '');
    // The text of a list does not tell which option is marked.
    if (!(field instanceof PDFOptionList) && shown.every((s) => s.text === text)) return false;
    return !(text && shown.every((s) => s.text) && hasFormat(field));
  } catch {
    return true; // drawing it fails too, and then the viewer goes on drawing the fields
  }
}

const isPassword = (field: PDFField) => field instanceof PDFTextField && field.isPassword();

const VALUE_KEYS = ['V', 'DV', 'RV'].map((key) => PDFName.of(key));

/** The groups a field is in. They can hold its value too. */
function parentsOf(field: PDFField): PDFDict[] {
  const out: PDFDict[] = [];
  for (let at = dictIn(field.acroField.dict, 'Parent'); at && !out.includes(at) && out.length < 20; at = dictIn(at, 'Parent')) out.push(at);
  return out;
}

/**
 * Takes the text of a replaced password out of the places where the file may still have it: the default value, the formatted value and
 * the values of the groups it is in, unless another field has its value from there.
 */
function forgetOld(field: PDFField, all: readonly PDFField[]) {
  const [, ...copies] = VALUE_KEYS;
  for (const key of copies) field.acroField.dict.delete(key);
  const groups = parentsOf(field);
  for (const key of VALUE_KEYS) {
    const holders = groups.filter((g) => g.has(key));
    if (holders.length === 0) continue;
    const inUse = new Set(all.filter((f) => f !== field).map((f) => [f.acroField.dict, ...parentsOf(f)].find((d) => d.has(key))));
    for (const g of holders) if (!inUse.has(g)) g.delete(key);
  }
}

/** The references in an object that pdf-lib could not read and keeps as it is (`12 0 R`). Finds too many rather than too few. */
function refsIn(broken: PDFInvalidObject): PDFRef[] {
  const bytes = new Uint8Array(broken.sizeInBytes());
  broken.copyBytesInto(bytes, 0);
  const words = new TextDecoder('latin1').decode(bytes).match(/\d+|[A-Za-z]+/g) ?? [];
  const out: PDFRef[] = [];
  words.forEach((w, i) => { if (w === 'R' && i > 1 && /^\d/.test(words[i - 1]) && /^\d/.test(words[i - 2])) out.push(PDFRef.of(Number(words[i - 2]), Number(words[i - 1]))); });
  return out;
}

/** Deletes what the file does not use any more, such as old drawings. pdf-lib would save it all the same, and it may hold a password. */
function dropUnused(doc: PDFDocument) {
  const used = new Set<PDFRef>();
  const todo: (PDFObject | undefined)[] = Object.values(doc.context.trailerInfo);
  while (todo.length) {
    let object = todo.pop();
    if (object instanceof PDFRef) {
      if (used.has(object)) continue;
      used.add(object);
      object = doc.context.lookup(object);
    }
    if (object instanceof PDFInvalidObject) for (const ref of refsIn(object)) todo.push(ref);
    if (object instanceof PDFStream) object = object.dict;
    if (object instanceof PDFDict) for (const value of object.values()) todo.push(value);
    else if (object instanceof PDFArray) for (let i = 0; i < object.size(); i++) todo.push(object.get(i));
  }
  for (const [ref] of doc.context.enumerateIndirectObjects()) if (!used.has(ref)) doc.context.delete(ref);
}

/** Whether every place of a field has a drawing whose text we cannot tell. */
function mayBeRight(field: PDFField, reader: ShownReader): boolean {
  try {
    return reader.of(field).every((s) => s.text && !s.readable);
  } catch {
    return false;
  }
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
  if (field instanceof PDFTextField && field.isPassword()) {
    // The text of a password stays in the file: the page only learns that there is one.
    return { ...base, kind: 'text', multiline: field.isMultiline(), password: true, stored: !!field.getText(), maxLength: field.getMaxLength() ?? 0 };
  }
  if (field instanceof PDFTextField) {
    return { ...base, kind: 'text', value: field.getText() ?? '', multiline: field.isMultiline(), password: false, maxLength: field.getMaxLength() ?? 0 };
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
 * drawing the fields that relied on it. It stays when one of them cannot be drawn and shows nothing or an old value.
 *
 * A password is never printed: it is drawn as stars, also when flattening, and older drawings of it are deleted.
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

  const touched = new Set(changedFields);
  const needsSans = (field: PDFField) => {
    try {
      return isTextual(field) && needsLiberation(fieldText(field));
    } catch {
      return false; // drawing it fails too, and says so
    }
  };
  const plain = fields.filter((f) => !(f instanceof PDFSignature) && !(f instanceof PDFButton));
  // Whether the saved form has fields drawn with our font, from now or from an earlier save.
  const ours = !flatten && (savedOurFont(acro) || changedFields.some(needsSans));
  const viewerDrew = acro.lookup(NEED_APPEARANCES) === PDFBool.True;
  const reader = new ShownReader();
  // Fields the user did not change, but that need a drawing because no viewer will draw them any more.
  const others = (flatten ? plain : fields).filter((f) => {
    if (touched.has(f)) return false;
    if (flatten && !isOnPage(form, f)) return false; // it is on no page, so it leaves nothing
    if (flatten && (isPassword(f) || (isTextual(f) ? missesDrawing(form, f) : !hasLook(f)))) return true;
    return (flatten || ours) && viewerDrew && isStale(f, reader);
  });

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
        const text = fieldText(field);
        if ([...text].some((ch) => ch !== '\n' && !canFill(ch.codePointAt(0)!))) throw new Error('A character has no glyph.');
        drawField(field, needsLiberation(text) ? sans! : plainPen());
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
      // A value we cannot draw (Hebrew, say). A flattened page must not show nothing or an old value in its place.
      if (flatten && (isPassword(f) || missesDrawing(form, f) || (viewerDrew && !mayBeRight(f, reader)))) throw e;
      // In a form that stays editable, the viewer must go on drawing the fields, unless this one has a drawing that we cannot read
      // and that may well be right.
      if (!mayBeRight(f, reader)) viewerDraws = true;
    }
  }

  if (flatten) {
    const widgets = widgetsOf(doc, plain);
    for (const field of plain) {
      if (isPassword(field)) for (const group of parentsOf(field)) for (const key of VALUE_KEYS) group.delete(key);
      try {
        for (const { widget, page, drawing } of placesOnPages(form, field)) {
          if (!drawing) continue; // nothing to see in this place, so nothing to keep
          const key = page.node.newXObject('FlatWidget', drawing);
          const r = widget.getRectangle();
          page.pushOperators(pushGraphicsState(), translate(r.x, r.y), drawObject(key), popGraphicsState());
        }
      } catch {
        throw fieldFailed(field);
      }
      try {
        form.removeField(field);
      } catch {
        // pdf-lib only removes fields with a drawing and a page in every place
        try {
          form.acroForm.removeField(field.acroField);
        } catch {
          // already detached
        }
        doc.context.delete(field.ref);
      }
    }
    for (const w of widgets) if (w instanceof PDFRef) doc.context.delete(w);
    dropAnnots(doc, widgets);
  } else {
    for (const f of changedFields) if (isPassword(f)) forgetOld(f, fields);
    ensureDefaultFonts(doc, acro, [...dasBefore, ...collectDas(drawn)]);
    if (viewerDraws) acro.set(NEED_APPEARANCES, PDFBool.True);
    else acro.delete(NEED_APPEARANCES);
  }
  if (info.xfa || (flatten ? plain : drawn).some(isPassword)) dropUnused(doc);
  return { changed: changedFields.length };
}
