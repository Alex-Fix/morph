# PDF form filling

Date: 2026-12-21 · Status: implemented (issue #170, the part that was left)

## What it does

A new mode "Fill form" in `/pdf`. The user picks a PDF, sees the fields of its AcroForm, fills them and saves a new PDF. Optionally the form is flattened (made non-editable). Everything runs on the device: the worker ops `form-read` and `form-fill` in `pdf-ops.ts` (pdf-lib), behind the `ToolRunner` port like the other modes.

Files in `src/app/tools/pdf/`: `pdf-form-model.ts` (types, limits, value checks; no pdf-lib), `form-chars.ts` (which characters work), `pdf-form.ts` (read the form, write values, flatten; pdf-lib), `form-draw.ts` (draws the fields), `form-panel.ts/html/scss` (the view), plus small additions to `pdf-job.ts`, `pdf-ops.ts`, `pdf-tool.service.ts`, `pdf-page.*`.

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
- **Characters outside WinAnsi**: since #253 all letters of Liberation Sans work, except right-to-left ones (`2026-12-24-pdf-form-fonts.md`). For the others (Hebrew, Arabic, CJK, emoji, tabs) the panel states the limit above the fields, checks every value live (`unencodableChars`), shows the offending characters under the field, disables Save and says next to it how many fields to fix (a button that goes to the first one). The worker checks again and throws `pdf_form_chars`.
- **Max length** is enforced by the input and checked again in the worker. **Options** (radio, non-editable dropdown, list) must be listed options.
- **Only changed fields are written.** Untouched fields keep their look and cannot fail on old content.
- **Appearances**: only changed fields are redrawn, one by one (`drawField`), never the whole form: the save runs with `updateFieldAppearances: false` and flatten has its own loop, so an old value in an untouched field cannot block the save or restyle it. If a field cannot be drawn (for example an existing Hebrew value) the save fails with the fixed text "A form field could not be saved." and the field's name from the PDF is shown after it (`ToolError.detail`, screen only, never stats). Without flatten `/NeedAppearances true` is set, but not when the form has fields drawn with Liberation (see the newer note).
- **Default fonts**: drawing rewrites a field's `/DA` to `/Helvetica`, which a viewer redrawing the field (poppler, NeedAppearances) looks up in the AcroForm `/DR`. When a changed field's `/DA` (before or after drawing) names Helvetica, Helv, ZapfDingbats or ZaDb and `/DR /Font` lacks it, the standard font is embedded and listed there. Entries that exist are left alone.
- **Flatten**: own loop over the form's fields (pdf-lib's `flatten` fails on the first odd field). Signature and button fields are never flattened and stay as they are. A text, dropdown or list field with a place on a page but no appearance there is drawn first; if its value cannot be drawn, the save fails and names the field. The same goes for a value that differs from an old drawing in a form that asks viewers to draw (`/NeedAppearances`). A tick box place without an appearance for "off", and any place on no page, is left out. If the value of a tick box names none of its appearances, the state of the place (`/AS`) decides; if that does not help, the save fails and names the field. pdf-lib 1.17 leaves widgets that are children of their field on the page as orphans; `dropAnnots` removes exactly the widgets of the flattened fields (by reference or direct dictionary), so links and other annotations stay.
- **Error texts are fixed keys**: `pdf_form_chars` ("These characters cannot be saved in a PDF form."), `pdf_form_value`, `pdf_form_save` carry no typed text, so an error message cannot hold user input (statistics record only the key, #267). The offending characters are shown only by the panel, live. Editable dropdowns are checked like text fields (their value is a one-item list, so its first item is checked).
- **Warnings** (panel, 8 languages): signature fields present and the form is flattened or changed (existing signatures become invalid); a password-type field is being filled (stored as plain text); a flattened form shows stars in place of a password. **Passwords** (owner's decision, 2026-12-24) are never printed. A password already in the file is not given to the page: the field is empty and says that one is stored, and typing replaces it. Left empty, it stays as it is. When a form with passwords is flattened, or a password is replaced, everything the file no longer uses is deleted, so old drawings and values do not stay in it unseen. The same goes for the XFA part. A replaced password is also taken out of `/DV`, `/RV` and the group the field is in, unless another field has its value from that group.
- **Hints**: the field's `/TU` tooltip is shown next to the page as a secondary hint. Option lists and radio groups have "Clear selection". Any change to a field or to Flatten removes an earlier result, so an old file cannot be downloaded by mistake. While saving, the panel shows Cancel (aborts the worker run). Edited values are kept in one record changed in place (a revision signal), not copied per keystroke.
- **Size and count**: files over 100 MB (`MAX_FORM_BYTES`) and forms over 5000 fields are refused. The other PDF modes have no explicit byte cap, so this is the first.
- **Preview**: not drawn; the field list shows the page of each field. The thumbnail mechanism of Arrange could be reused later.

## Privacy

Nothing leaves the device. Stats carry tool `pdf`, converter `fill`, `pdf` to `pdf`, size and status; never field names, values or file names. Reading the form is not reported.

## Not done

Right-to-left and Asian scripts, signing fields, XFA, JavaScript calculations and format scripts of fields (values are written as typed), page preview with fields drawn on it.
