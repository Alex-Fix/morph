# Word to PDF

Date: 2026-12-23 · Status: approved (all recommended decisions) · Issue #236

## What it is

A "Word to PDF" tab in Document converters (`/docs`). It turns a .docx into a PDF with selectable text, on the device. The result is a clean version of the content. It does **not** match Word's pages, and the page says so before the person converts.

| Kept | Not kept |
|---|---|
| Headings, paragraphs, bold, italic, underline, alignment | Exact fonts, text sizes, colours and line breaks |
| Lists, links, page breaks | Headers, footers, columns, margins |
| Tables with borders and wrapped cells | Column widths and cell colours |
| PNG and JPEG pictures | Text boxes, charts, EMF/WMF pictures, original picture size |

## UI

- New tab "Word to PDF", after "Word to HTML". `/docs?do=wordpdf` opens it.
- Choose or drop a .docx, then Page (A4 or Letter), Font (Sans-serif or Serif), Page numbers, and "Make PDF".
- Result: page count, size, Download, and a list of what was left out ("2 pictures could not be included").
- Draft hint above the button: "The text, tables and pictures are kept. The pages will not look exactly like in Word."
- States: no file, reading, making with Cancel, result, error (.doc, damaged, too large, too many pages).
- No mockup needed: it follows the Text to PDF controls and the existing Word drop area.

## How it works

1. Reuse the file checks from `docs/convert.ts` (25 MB, 200 MB unpacked).
2. In a new Web Worker, `mammoth` (already used) reads the file. Its `transformDocument` hook gives the document model, which holds alignment, page breaks, tables and pictures. No HTML is made or shown.
3. A new pure module turns the model into the `Block` list of Text to PDF.
4. `topdf/layout.ts` gains table, picture, alignment, underline and page-break support. These are additions; Text to PDF output must not change.
5. `pdf-lib` writes the PDF with embedded fonts, including only the letters used where that works.

**Fonts are the key point.** The PDF fonts Text to PDF uses can't draw Polish ł, Turkish ğ or any Cyrillic, so three of Morph's nine languages would show "?". Real fonts must be embedded:

- `@pdf-lib/fontkit` 1.1.1, MIT, about 340 KB gzipped, loaded on demand. Its last npm update was in 2022.
- Liberation Sans and Serif 2.x, four styles each: 3.2 MB, or about 1.7 MB gzipped. Only the styles needed are fetched.
- Fonts are served from our origin in a versioned folder with the licence file, and cached on first use like the other engines.
- Liberation Sans 2.1.5 has the Polish, Turkish, Ukrainian, Greek and Hebrew letters I checked, but not Arabic. Other characters become "?" and are counted, as in Text to PDF.
- Use the 2.x files (OFL), not those inside `pdfjs-dist`, which are an older GPLv2 version.

## Options considered

| Option | Extra download | Quality | Licence | For | Against |
|---|---|---|---|---|---|
| **A. mammoth + our layout + pdf-lib with fonts (recommended)** | Up to about 2 MB, once | Clean and readable, not Word's layout | MIT code, OFL fonts | Real PDF file, same in every browser, reuses our code | Table and picture layout is new code; layout is lost |
| B. `docx-preview` 0.4.1 + the browser's Print dialog | Small (package is 1 MB unpacked, plus jszip) | Closer to Word; varies per browser | Apache-2.0 | Little code; the browser handles all scripts | No direct download: the person must pick "Save as PDF"; untrusted document markup and styles in our page |
| C. LibreOffice as WebAssembly | About 78 MB package (`@bentopdf/libreoffice-wasm`); another is 254 MB unpacked | Best, near Word | MPL-2.0 | Real layout, headers and footers | Very large, heavy on phones, third-party builds, may need cross-origin isolation headers we don't send |

**Recommendation: A.** It gives a real file everywhere at a small size. Choose C only if matching Word matters more than size and phone support.

## Privacy and safety

- No upload, new origin, permission or CSP change. New same-origin font files only.
- Stats use the existing fields: tool `docs`, converter `docx-to-pdf`, size and status. No text or file name.
- The .docx is untrusted: keep the size checks, add a picture size limit and the existing 500-page limit. Linked pictures are never fetched. Only http, https and mailto links become clickable.
- The PDF title is "Document", not the file name. Author and other Word details are not copied.

## Search, languages and docs

- `tabs.ts`: add `wordpdf`. `jobs.ts`: `docs-word-pdf` replaces `gap-word-pdf`; "PDF to Word" stays a gap. Update the 8 `jobs.ts` language files and the phrase tests.
- Update the tool description, help, SEO text, README, `docs/docker-images.md` and the search note.
- `angular.json`, `ngsw-config.json`, `offline.mjs`, nginx cache rules and `check:assets` get the font folder.
- The privacy page needs no change.

## Testing plan

- **Unit:** model to blocks; nested lists; tables with merged cells and rows longer than a page; pictures wider than the page; page breaks; alignment; links; limits.
- **Fonts:** open the PDF with pdf.js and compare the extracted text for all 9 languages. Check that partial font embedding draws correctly.
- **Text to PDF:** unchanged results on existing tests.
- **Real files:** from Word, Google Docs and LibreOffice: letter, CV, contract with numbered clauses, report with pictures, tracked changes, damaged file, zip bomb.
- **Built app:** extend `check:docx`, because .docx once broke only in the production bundle. Also check offline after first use and Cancel.
- **UI:** 1280, 390 and 320 px, five themes, German and Ukrainian, keyboard only.

## Decisions for the owner

1. Is a clean PDF that does not match Word's page layout good enough? (yes/no, recommended: **yes**; no = option C, about 78 MB)
2. Add the `@pdf-lib/fontkit` library (MIT, about 340 KB)? (yes/no, recommended: **yes**; without it Polish, Turkish and Ukrainian letters fail)
3. Host the Liberation fonts ourselves (OFL, about 1.7 MB, loaded only when used)? (yes/no, recommended: **yes**)
4. Include PNG and JPEG pictures in the first version? (yes/no, recommended: **yes**)
5. Open a follow-up ticket to use the same fonts in Text to PDF? (yes/no, recommended: **yes**)

## Not built

Old .doc files, headers and footers, exact layout, PDF to Word, right-to-left layout, Arabic and Asian scripts, several files at once.

## Spike findings (2026-12-23)

Measured in a production `ng build` in desktop Chrome, inside a module worker and under the site's real Content-Security-Policy. None of the findings contradicts a decision.

| Question | Result |
|---|---|
| `mammoth` in a worker bundle | Works, with the same `default` handling as on the page (`mammoth-api.ts`). Returning an empty document from `transformDocument` gives the model and skips making HTML. |
| `@pdf-lib/fontkit` in a worker bundle | Works. No `eval`, so the policy is untouched. |
| Partial font embedding | Correct in all 9 languages and all 8 font files: the pages are pixel for pixel the same as with the whole fonts, and `pdftotext` gives back the exact text. One page per font file: 187 KB partial, 1.8 MB whole. Partial embedding is also twice as fast. |
| Ligatures | Switched off (`liga`, `clig`), so a line is exactly as wide as the sum of its letters. |
| Letters missing from Liberation | The non-breaking hyphen and the check box signs. They are drawn as "-", "[ ]" and "[x]". The hryvnia, numero and euro signs are there. |
| List numbers | The model has only "numbered" and the level, as feared. But it passes one free text field of each list level through. So we read `numbering.xml` and `styles.xml` ourselves, give `mammoth` a copy in which that field holds the list id and level, and count the numbers with Word's rules. "a)", "1.1", restarted lists and numbers that come from a style work. No warning is needed for them. |
| Hidden text | `mammoth` shows text that Word hides. The same trick (a marker in `highlight`) finds it, so it is left out and the page says so. |
| Picture size, crop | The size on the page can be passed through in the picture's title. Without it a cropped picture would show, or at least contain, the part that was cut off. |

## Implementation notes

- **Layout** moved from `tools/topdf/` to `shared/pdf/`, because tools may not import each other. Text to PDF gives the same pages as before.
- **Fonts** are in `web/public/fonts/liberation-2.1.5/` with their licence, so `angular.json` needs no entry. `check:assets` compares every file with a stored hash.
- **Text to PDF uses the same fonts since #246.** The font code moved to `shared/pdf/` (`pdf-fonts.ts`, `load-font.ts`), and Liberation Mono (four files, 1.2 MB, from the same release, same licence file) was added for code, tables and the monospace choice. Its work moved to a worker (`tools/topdf/topdf.worker.ts`), because embedding fonts takes longer, and can be cancelled.
  - All WinAnsi letters are in Liberation and the letters are as wide as those of Helvetica, Times and Courier, so pages break where they did before.
  - Text to PDF used to work offline without any download. To keep that, it uses the standard PDF fonts when the Liberation files cannot be loaded and the text has only letters those have. Any other text gets the same error as Word to PDF.
  - Liberation has zero-width characters (joiners, direction marks), but `pdf-lib` draws them as wide as a space. They are now left out in both tools (`clean-text.ts`).
  - Hebrew was "?" and is now drawn. Its words follow each other from left to right, so the result says so, as in Word to PDF. Text to PDF draws Hebrew words apart from the rest, because `fontkit` turns a whole piece around when it starts with Hebrew, also numbers and Latin words. Word to PDF does not do this yet.
  - **Marks on letters** (Hebrew points, stress marks) are drawn by `shared/pdf/marks.ts`, because `pdf-lib` writes only the glyphs of `fontkit`'s layout and drops the places of the marks. It puts the points of a Hebrew letter in the order fonts expect (dot of shin or sin, dagesh, vowel), so the font gives the letter with its dot as one glyph, and moves the other marks with `TJ` and `Ts`. Checked against Chrome's own drawing of the same text in Sans and Mono. Word to PDF does not use it yet: there a shin dot lands on the left, where it reads as sin, and vowels are at the edge of their letter.
  - `fontkit` fails on some marks in Liberation Mono (B with an ogonek), which stopped the whole PDF. `embedLiberation` no longer asks for the places of marks, and `marks.ts` leaves such a mark where it is.
  - **Offline:** a PDF loads only the styles it uses, so bold or Serif could still be missing offline after a first PDF. After each PDF, both tools now have the service worker save the font files that are not saved yet (`shared/pdf/save-fonts.ts`; twelve files, 2.4 MB on the way, once). Not when the browser asks to save data (`saveData`): then only the styles used are saved.
- **What `mammoth` reads** is not the file itself but a new, small .docx written by `docx-prepare.ts`. It holds only elements the code knows and that are visible, so unknown content is left out instead of shown. This replaces the markers (`highlight`, picture title) of the spike. All parts, also styles and lists, are read with their namespaces (`docx-xml.ts`), so other prefixes or `<w:vanish></w:vanish>` make no difference. `jszip` and `@xmldom/xmldom` are now direct dependencies, in the versions `mammoth` already brought in.
- **Pictures** have their size from Word, limited to the page. Cropped and turned ones are redrawn, so the part that was cut off is not in the PDF. When a part is hidden in a way Morph cannot copy (round or other shapes, groups, tiles, cropped pictures of old drawings), the picture is left out and counted, like those it cannot draw (WMF, EMF, linked files). Hidden pictures are never read.
- **Picture files** are written again with only what is needed to show them. A JPEG ends at the end of its main image and keeps only JFIF, colour profile and Adobe colour data; a PNG keeps only its first picture.
- **Hidden** means hidden by the text, its style, the paragraph or table style, the document defaults, or a hidden table row. A table style that hides only some of its cells hides the whole table. If any of them says so it is left out, unless the text itself says it is visible.
- **Pages:** page breaks, "page break before" and sections that start on a new page are kept. In a table row higher than a page each column breaks between its own lines. A heading stays with the picture or first table row below it.
- **ZIP check:** a file with bytes in front of the ZIP, or with any ZIP64 mark, is not read, because the unzip library would read another list of files than the one checked. After that the entries the library found are compared, byte range by byte range, with the ones checked. This also protects Word to HTML.
- **Text:** hidden text is left out, tracked changes are shown as accepted, comments are left out, footnotes and endnotes are at the end. The page numbers in a table of contents are the ones Word saved, so they may not match the PDF.
- **Notices:** headers and footers, charts, equations, hidden text, comments, tracked changes, unusual list numbers and right-to-left text each have one sentence, shown only when the document has them.
- **Limits:** 25 MB file, 200 MB unpacked, 60 million characters of XML in all parts together, 3 million characters of text and list numbers, 500 pages, 40 megapixels a picture.
- **Tab:** made when first opened, then kept, so looking at another tab does not lose the PDF. Both Word tabs use the same file, whichever it was chosen in; another file drops the PDF of the old one.
- **Speed** (desktop Chrome): a normal file well under a second, 294 pages of text and tables 8 seconds.

- **Alternatives and fields:** where a file offers a new and an older form of something, the new one counts, and older text is never used in its place. Text in the code of a field is left out. Text boxes are read; text that cannot be shown (inserted documents, unknown elements) gets a notice.
- **Size of the copy:** long style and link ids are replaced by short ones, and the copy has the same 60 million character limit as the XML it is made from.

## Not verified

- Safari and Firefox.
- Speed and memory use on phones.

## Build split for #236

1. `web-developer`, spike first: production worker bundle, partial fonts in 9 languages, list numbers. Report before going on.
2. `web-developer`: fonts and asset pipeline, then model to blocks, layout additions, worker, and last the tab and search job. All with tests.
3. `i18n-docs`: 8 languages, help, SEO, README, docker and search notes; saves this note.
4. In parallel: `code-reviewer`, `tester`, `security-reviewer` (new dependency, untrusted files), `ui-reviewer`.
