# PDF form filling

Date: 2026-12-21 · Status: implemented (issue #170, the part that was left)

## What it does

A new mode "Fill form" in `/pdf`. The user picks a PDF, sees the fields of its AcroForm, fills them and saves a new PDF. Optionally the form is flattened (made non-editable). Everything runs on the device: the worker ops `form-read` and `form-fill` in `pdf-ops.ts` (pdf-lib), behind the `ToolRunner` port like the other modes.

Files in `src/app/tools/pdf/`: `pdf-form-model.ts` (types, limits, WinAnsi check, value checks; no pdf-lib), `pdf-form.ts` (read the form, write values, flatten; pdf-lib only), `form-panel.ts/html/scss` (the view), plus small additions to `pdf-job.ts`, `pdf-ops.ts`, `pdf-tool.service.ts`, `pdf-page.*`.

## Fields

| pdf-lib type | Input | Value |
| --- | --- | --- |
| text field | text box, textarea when multiline, password type when it is a password field, `maxlength` set | string |
| checkbox | checkbox | boolean |
| radio group | radio buttons plus "Clear selection" | selected option or `''` |
| dropdown | select; text box with suggestions when the dropdown is editable | string[] |
| option list | listbox, multiple when the field allows it | string[] |
| signature, button, unknown | listed under "Fields that are not filled" | none |
| any read-only field | listed in the same place, never written | none |

The page of a field is found from the page annotation lists (one pass, widget dictionary to page), not by searching per field, so hundreds of fields stay fast. A field whose widget is on no page shows no page.

## Edge cases

- **No form / empty form**: "This PDF has no form fields to fill." (`getForm()` would create an empty AcroForm, so the catalog is checked first).
- **Password-protected**: the shared `open()` gives the existing message.
- **XFA**: when `/XFA` is present the panel warns that fields may be missing; a PDF with only XFA gives a clear message. On save the XFA part is dropped (pdf-lib does it too), otherwise Acrobat would show the XFA data and hide what was filled.
- **Characters outside WinAnsi** (Cyrillic, Greek, CJK, emoji, tabs): form text is drawn with a standard PDF font. (Word to PDF and Text to PDF have since brought fontkit and the Liberation fonts; using them here is not done, because a field that stays editable needs the whole font in the form and viewers redraw such fields differently.) So the panel states the limit above the fields, checks every text value live (`unencodableChars`), shows the offending characters under the field, disables Save and says next to it how many fields to fix (a button that goes to the first one); the worker checks again and throws `pdf_form_chars` naming them. Nothing crashes. Embedding a font would be the way to lift this limit.
- **Max length** is enforced by the input and checked again in the worker. **Options** (radio, non-editable dropdown, list) must be listed options.
- **Only changed fields are written.** Untouched fields keep their look and cannot fail on old content.
- **Appearances**: only changed fields are redrawn, one by one (`updateAppearances(font)`), never the whole form: the save runs with `updateFieldAppearances: false` and flatten has its own loop, so an old value in an untouched field cannot block the save or restyle it. If a field cannot be drawn (for example an existing value outside WinAnsi) the save fails with the fixed text "A form field could not be saved." and the field's name from the PDF is shown after it (`ToolError.detail`, screen only, never stats). Without flatten `/NeedAppearances true` is set.
- **Default fonts**: pdf-lib rewrites a drawn field's `/DA` to `/Helvetica`, which a viewer redrawing the field (poppler, NeedAppearances) looks up in the AcroForm `/DR`. When a changed field's `/DA` (before or after drawing) names Helvetica, Helv, ZapfDingbats or ZaDb and `/DR /Font` lacks it, the standard font is embedded and listed there. Entries that exist are left alone.
- **Flatten**: own loop over the form's fields (pdf-lib's `flatten` fails on the first odd field). Signature and button fields are never flattened and stay as they are. A field whose widget has no appearance (after a redraw attempt for fields with a value) or no page is taken out of the form instead of failing. pdf-lib 1.17 leaves widgets that are children of their field on the page as orphans; `dropAnnots` removes exactly the widgets of the flattened fields (by reference or direct dictionary), so links and other annotations stay.
- **Error texts are fixed keys**: `pdf_form_chars` ("These characters cannot be saved in a PDF form."), `pdf_form_value`, `pdf_form_save` carry no typed text, so an error message cannot hold user input (statistics record only the key, #267). The offending characters are shown only by the panel, live. Editable dropdowns are checked like text fields (their value is a one-item list, so its first item is checked).
- **Warnings** (panel, 8 languages): signature fields present and the form is flattened or changed (existing signatures become invalid); a password-type field is being filled (stored as plain text).
- **Hints**: the field's `/TU` tooltip is shown next to the page as a secondary hint. Option lists and radio groups have "Clear selection". Any change to a field or to Flatten removes an earlier result, so an old file cannot be downloaded by mistake. While saving, the panel shows Cancel (aborts the worker run). Edited values are kept in one record changed in place (a revision signal), not copied per keystroke.
- **Size and count**: files over 100 MB (`MAX_FORM_BYTES`) and forms over 5000 fields are refused. The other PDF modes have no explicit byte cap, so this is the first.
- **Preview**: not drawn; the field list shows the page of each field. The thumbnail mechanism of Arrange could be reused later.

## Privacy

Nothing leaves the device. Stats carry tool `pdf`, converter `fill`, `pdf` to `pdf`, size and status; never field names, values or file names. Reading the form is not reported.

## Not done

Embedded fonts for non-Latin text, signing fields, XFA, JavaScript calculations and format scripts of fields (values are written as typed), page preview with fields drawn on it.
