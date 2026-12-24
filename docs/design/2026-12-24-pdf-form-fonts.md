# PDF form fill: letters beyond Western European

Date: 2026-12-24 · Status: approved by the owner on 2026-12-24, option A; implemented (see "Implementation") · Issue #253 · Builds on PR #262 (#246)

## What it is

"Fill form" in `/pdf` accepts every letter Liberation Sans has, except right-to-left scripts. That covers Polish, Turkish, Ukrainian and other Cyrillic, Greek, Vietnamese and the other Latin alphabets. Today any character outside WinAnsi blocks Save (so ł, ğ, ő, ș fail too, not only Cyrillic).

This replaces the "Characters outside WinAnsi" limit in `2026-12-21-pdf-form-fill.md`.

Still refused, with the message under the field: Hebrew, Arabic, Georgian, Armenian, Asian scripts, emoji, tabs and invisible characters.

A related bug, found by reading the code and not run: a dropdown or list whose own options are Cyrillic passes the panel's check and then should fail to save. This design fixes it.

## UI

- No new controls and no mockup.
- Hint above the fields: "Latin, Cyrillic and Greek letters work. Hebrew, Arabic, Asian scripts and emoji cannot be saved here."
- Error under a field: "These characters cannot be saved in this field: {chars}." Invisible characters are shown as their code (U+200B).
- When Flatten is off and a value needs the new font: "The font for these letters is added to the PDF (about 0.2 MB). Chrome can drop some of them when a field is edited there. Use Flatten for a final copy."
- Offline without the saved font: the existing "The fonts for the PDF could not be loaded…" error. What was typed stays.

## How it works

1. **Font per field.** WinAnsi-only text keeps Helvetica, as today, with no download. Otherwise Liberation Sans Regular (same letter widths). For a list, the text to draw is all its options; for a dropdown, the selected one.
2. **Load only when needed.** The worker decides which fields need the font before changing anything, then loads fontkit and one font file. `form-fill` gets a `fontsUrl`; `fillForm` becomes async.
3. **Whole or partial font.** Flattened: only the letters used. Still editable: the whole font, once per save. `embedLiberation` gets an option; default stays partial.
4. **Editable fields.** The font is added to the form's `/DR` under a name the file does not use yet; `/DA` and the field's drawing use the same name. An existing font called `LiberationSans` is not replaced.
5. **Live check.** `isWinAnsi` becomes `canFill`: WinAnsi or a table of Liberation's letters (2,327 characters in 125 ranges), tested against the font file. The worker checks again.
6. **Marks.** Text is drawn in NFC; the stored value stays as typed. For marks with no composed letter, a wrapper around pdf-lib's drawing uses `showMarked` from `marks.ts`.
7. **Unchanged fields** are not touched. When flattening, an old value without a drawing can use Liberation too.

`PdfJob` is only used between the page and its worker, so no version bump.

## Options

| Option | For | Against |
|---|---|---|
| **A. Whole font when editable, partial when flattened (recommended)** | Fields stay editable with the right letters; small flattened files; Western European forms unchanged | About 0.2 MB more per editable save; new `/DR` code; viewers must be tested |
| B. Always a partial font | Smallest files, less code | Letters not used yet are missing when the field is edited elsewhere; viewers may redraw at once (`NeedAppearances`) |
| C. New letters only with Flatten on | Simplest and safest | The form can't be edited afterwards |

A, after a short viewer spike. If editable fields look wrong in a major viewer, fall back to C.

## Privacy and safety

- Nothing typed leaves the device. The font is one fixed file from our own origin.
- No new dependency, origin, CSP entry, permission or stored data.
- Stats unchanged. Error texts never contain typed text.
- The PDF is untrusted: `/DR` may be missing, shared or malformed. Read it defensively.

## Languages and docs

- `tools/pdf.ts` in 8 languages: two changed texts, one new.
- `2026-12-21-pdf-form-fill.md`, README, `docs/docker-images.md`, lists of tools using Liberation (nginx comment, `components.json`).
- Privacy page: no change.

## Testing

- Characters: all nine languages, Greek, Vietnamese accepted; Hebrew, Arabic, CJK, emoji, invisibles refused; table equals font.
- Saving: all field types with Cyrillic, right-aligned and rotated fields, automatic size.
- Fonts: WinAnsi-only never loads the font; mixed forms; `/DR` missing or name clash; refilling a saved file.
- Read back with pdf.js; compare pictures in poppler and pdf.js.
- By hand: Acrobat Reader, Chrome, Firefox, Apple Preview.
- `check:docx`: fill online, offline after first use, offline before it.
- Speed: 100,000 characters and 5,000 fields; Cancel works. UI at 390 and 1280 px.

## Decisions for the owner

The owner chose A, with the faster line breaking for Helvetica too.

1. Option A, with C as fallback if the viewer spike fails? (recommended: yes)
2. About 0.2 MB more per editable file is fine? (recommended: yes)
3. Leave Hebrew out for now? (recommended: yes; order can come out wrong next to numbers or Latin words)
4. Can you test in Acrobat Reader and Apple Preview? (we can't here)

## Not built

Right-to-left and Asian scripts, emoji, matching the form's bold or serif font, reusing a font already in the PDF, removing the font of an earlier save.

## Not verified

Acrobat Reader and Apple Preview; Safari and phone memory.

## Build split

Start after approval and after #262 is merged: web-developer spike (A or C) → web-developer build → i18n-docs → code, test, security and UI reviews → release-ops on "merge".

## Implementation

The viewer spike came before the build. It confirmed option A and asked for these changes to the plan above:

- **`/NeedAppearances` is not set when the form has fields in our font**, now or from an earlier save. With it, viewers draw the fields again themselves and can lose letters. If the file already has it on, its fields may have no drawing or an old one, so the save first draws every field that does not show its value, and then removes the setting. Fields that already show their value keep their look; a value that a format script (`/AA /F`) shows in another way is left alone. If a field has a value we cannot draw (Hebrew, say) and any of its places shows nothing or another text, the setting stays on. Only a drawing whose text we cannot read (a composite or partial font, or too big) counts as right. Forms with Western European text only still get it, as before. Flattening such a file also draws the out-of-date fields first, and fails with the field's name when it cannot.
- **Own drawing** (`form-draw.ts`) in place of pdf-lib's, for both fonts. Lines are broken in one pass with the widths kept for each letter (`wrap` and `measurer` of `shared/pdf/`); pdf-lib measured the rest of the text again for every word. A word wider than the field is cut, where pdf-lib let it run out of the field.
- **Automatic font size** is found by halving (about nine tries) and must fit without cutting words. The file keeps it as automatic; pdf-lib wrote the size it had found, so a longer text later on did not shrink.
- **`/ToUnicode` in blocks of at most 100** (`inBlocks` in `pdf-fonts.ts`), the limit in the rules. This is in `embedLiberation`, so Word to PDF and Text to PDF have it too.
- **Font name**: `MorphSans`, or `MorphSans2` and so on when `/DR` has that name. It is set before drawing, so `/DA`, the drawing and `/DR` agree.
- **The hint** says that Chrome can drop letters when a field is edited there, and points to Flatten.

Also different from the plan:

- The table has 2,175 characters: also without control characters, invisible ones and the object replacement character.
- Options of a dropdown or list that cannot be drawn are reported in the panel, no longer at saving.
- A password is drawn as stars while the form stays editable, since viewers no longer replace the drawing. A flattened form shows stars too, also for a password typed just now (see `2026-12-21-pdf-form-fill.md`).
- **Long values**: pdf-lib decodes a text with one function call for all its letters, which fails in a Chrome worker above about 62,900 letters. `long-text.ts` makes pdf-lib decode long texts in parts, so the limit of 100,000 works.
- **Reading old drawings** (`form-shown.ts`): each drawing is read once, in one pass, and at most 1 MB of it, packed or unpacked, and 50 MB for a whole form. The text of a list does not tell which option is marked, so in a form with `/NeedAppearances` on, lists are always drawn again.
- A tick box without a look for "off" keeps its own look. When flattening, a tick box place without a drawing is skipped, and the other places of the field are kept. If its value names none of its looks, the state of the place (`/AS`) decides, and if that does not help, the save fails and names the field.
- Deleting unused objects starts at the whole trailer and also follows the references inside objects that pdf-lib cannot parse, so nothing in use is lost.
- A font size below 1 in the file counts as 1.
- Both fonts use the line height of Helvetica, so fields of one form look alike.

Measured in Node: an editable save grows by about 230 KB; 100,000 characters take 1 to 2 seconds, with and without automatic size; 5,000 fields 5 to 6 seconds, flattened 11. `check:docx` fills and reads back 100,000 characters in Chrome. Pictures of a form with all field types were compared in poppler and Chrome.
