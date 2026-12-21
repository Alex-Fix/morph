import {
  PDFArray,
  PDFBool,
  PDFButton,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFField,
  PDFFont,
  PDFForm,
  PDFHexString,
  PDFName,
  PDFObject,
  PDFPage,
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
import { FormFieldInfo, FormInfo, FormValue, MAX_FORM_FIELDS, checkValue, isFillable, sameValue } from './pdf-form-model';

const ACRO_FORM = PDFName.of('AcroForm');
const XFA = PDFName.of('XFA');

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

function ensureDefaultFonts(doc: PDFDocument, acro: PDFDict, fieldDas: string[]) {
  const das = [...fieldDas];
  const own = acro.lookup(PDFName.of('DA'));
  if (own instanceof PDFString || own instanceof PDFHexString) das.push(own.decodeText());
  const wanted = new Set<string>();
  for (const da of das) for (const m of da.matchAll(TF)) if (STANDARD_FONT_FOR[m[1]]) wanted.add(m[1]);
  if (wanted.size === 0) return;
  let dr = acro.lookupMaybe(PDFName.of('DR'), PDFDict);
  if (!dr) {
    dr = doc.context.obj({}) as PDFDict;
    acro.set(PDFName.of('DR'), dr);
  }
  let fonts = dr.lookupMaybe(PDFName.of('Font'), PDFDict);
  if (!fonts) {
    fonts = doc.context.obj({}) as PDFDict;
    dr.set(PDFName.of('Font'), fonts);
  }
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
 */
export function fillForm(doc: PDFDocument, values: ReadonlyMap<number, FormValue>, flatten: boolean): { changed: number } {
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

  let font: PDFFont | undefined;
  const refresh = (field: PDFField) => {
    try {
      if (field instanceof PDFTextField || field instanceof PDFDropdown || field instanceof PDFOptionList) field.updateAppearances((font ??= doc.embedStandardFont(StandardFonts.Helvetica)));
      else if (field instanceof PDFCheckBox || field instanceof PDFRadioGroup) field.updateAppearances();
    } catch {
      throw fieldFailed(field);
    }
  };
  // The /DA strings are read before and after drawing, since drawing may rewrite them.
  const dasBefore = collectDas(changedFields);
  for (const f of changedFields) refresh(f);

  if (flatten) {
    const touched = new Set(changedFields);
    const plain = fields.filter((f) => !(f instanceof PDFSignature) && !(f instanceof PDFButton));
    const widgets = widgetsOf(doc, plain);
    const x = internals(form);
    for (const field of plain) {
      if (!hasAppearance(form, field) && !touched.has(field)) refresh(field);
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
    ensureDefaultFonts(doc, acro, [...dasBefore, ...collectDas(changedFields)]);
    acro.set(PDFName.of('NeedAppearances'), PDFBool.True);
  }
  return { changed: changedFields.length };
}
