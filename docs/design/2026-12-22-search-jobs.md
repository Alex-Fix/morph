# Search understands everyday jobs (design note)

Date: 2026-12-22 · Issue #224 · From the #206 UX audit. Mockup: `search/01-job-links.html`.

**Later change:** #227 renamed the tools and replaced the groups (`2026-12-23-tool-names-and-groups.md`). Tool names in this note are the old ones. A name covers only a tool's first tab, so that it hides no job link.

**Later change:** #306 added Enter on the home page, the correction of typing mistakes, groups in Ctrl+K and recent actions (`2026-12-27-search-and-file-actions.md`). #308 added the answer to "10 km in miles" above the results. The matching rules of this note did not change.

**Later change:** #314 to #316 made the extension's address bar and popup use this search, and added Ukrainian "компрес" (`2026-12-29-extension-search.md`).

**Status:** approved by the owner (2026-12-22, "as recommended"). Built in #224; what differs is under "Implementation notes". Points marked **(detail)** were settled while writing this note and were not part of what the owner approved.

## Problem

People search for what they want to do: "compress pdf", "sign a pdf", "shrink photo", "heic to jpg". The three search boxes look for text in tool names, groups and descriptions, and each does it differently:

| Box | Code | Today |
|---|---|---|
| Home | `pages/home/home-page.ts` | The whole query must appear as one piece of text. Uses the extra words in `ALIASES`. |
| Menu | `app.ts` | The same, but without `ALIASES`. Results stay in their groups; Enter prefers a name match. |
| Ctrl+K | `core/palette/palette-items.ts` | Every word must appear somewhere. Uses `ALIASES`, and puts recent and favorite tools higher. |

The extra words are English only. A result always opens the tool's first tab, so someone who searched for "sign a pdf" lands on Merge.

## What changes for people

- Home and menu: up to 3 job links above the tool results, for example "Make a PDF smaller". A link opens the tool on the right tab.
- Ctrl+K: the same jobs as rows, before the tools.
- All three boxes give the same jobs and the same tools in the same order.
- It works in the language shown. English words always work too.
- With an empty box nothing changes.

## Job list: `core/search/jobs.ts`

Plain data, no Angular:

```ts
export interface Job {
  id: string;      // 'pdf-compress', stable, never shown
  tool: string;    // tool id in the registry
  mode?: string;   // fixed tab name; left out when the tool has no tabs
  label: string;   // English text, the i18n key
  words: string;   // English search words, separated by spaces
}
```

First tools: PDF, Image toolkit, Image editor, Audio, Documents, Archives, Spreadsheet, Everyday utilities.

| Tool | Tab (`mode`) | Label |
|---|---|---|
| `pdf` | `merge` | Merge PDFs |
| `pdf` | `split` | Split a PDF |
| `pdf` | `organize` | Rotate or pick PDF pages |
| `pdf` | `arrange` | Reorder PDF pages |
| `pdf` | `compress` | Make a PDF smaller |
| `pdf` | `sign` | Sign a PDF |
| `pdf` | `redact` | Black out text in a PDF |
| `pdf` | `fill` | Fill in a PDF form |
| `pdf` | `text` | Get the text out of a PDF |
| `pdf` | `text` | Save PDF pages as images |
| `pdf` | `text` | Read a scanned PDF |
| `photo` | `resize` | Make a photo smaller |
| `photo` | `strip` | Remove the location from a photo |
| `photo` | `pdf` | Turn photos into a PDF |
| `photo` | `ocr` | Copy the text from a picture |
| `imgedit` | `edit` | Crop a picture |
| `imgedit` | `edit` | Rotate or flip a picture |
| `imgedit` | `icons` | Make a favicon |
| `imgedit` | `compare` | Compare two pictures |
| `video` | `convert` | Convert a video to MP4, WebM or GIF |
| `video` | `trim` | Trim a video |
| `audio` | `convert` | Convert a sound file to MP3 |
| `audio` | `convert` | Trim a sound file |
| `audio` | `convert` | Get the sound out of a video |
| `audio` | `transcribe` | Turn speech into text |
| `docs` | `docx` | Turn a Word file into HTML |
| `docs` | `wordpdf` | Turn a Word file into a PDF |
| `docs` | `markdown` | Turn Markdown into HTML |
| `docs` | `csvjson` | Convert between CSV and JSON |
| `archive` | `open` | Open a ZIP file |
| `archive` | `create` | Make a ZIP file |
| `sheet` | `open` | Save an Excel file as CSV |
| `sheet` | `create` | Turn a CSV file into Excel |
| `utils` | `units` | Convert units |
| `utils` | `password` | Make a strong password |
| `utils` | `bases` | Convert number bases |
| `utils` | `lorem` | Make placeholder text |

Labels are drafts; the final wording is checked in the build.

### Missing features

Morph cannot do these jobs. The search shows the closest real tool, and the label says what it really does. It never promises the missing job.

| Search | Opens | Label |
|---|---|---|
| PDF to Word | `pdf`, `text` | Get the text out of a PDF (no Word file) |
| HEIC to JPG | `photo`, `resize` | Open a HEIC photo (if this browser can) |

- HEIC: the Image toolkit accepts `.heic` names, but reading them is up to the browser, and it shows an error where the browser cannot. The build must check this in the browsers we support before the label is final. The Image converter does not accept HEIC, so `heic` leaves its search words **(detail)**.
- Two gaps are closed: #235 replaced "trim video" with the real job "Trim a video", and #236 replaced "Word to PDF" with "Turn a Word file into a PDF".

## Translations: `core/i18n/lang/<code>/jobs.ts`

- One file for each of the 8 languages next to English, spread into that language's dictionary. It is loaded only when the language is used.
- It holds the job labels (English label to translation), the search words of each job under the key `search:<job id>`, and the filler words of the language under `search:filler` **(detail: the keys)**. The matcher treats a missing `search:` key as "no words" and never shows it.
- Words are what people type, not a translation of the English list: "pdf verkleinern", "pdf kleiner machen", "komprimieren". Compound words get their parts as well.
- English words and filler words always count, whatever language is shown.
- German labels are neutral or use "Sie".

## Matcher: `core/search/match.ts`

Pure functions, no Angular or DOM. They replace `match` in `app.ts`, the filter in `home-page.ts` and `score` in `palette-items.ts`. `ALIASES` moves to `core/search/` and stays the English word list of the tools.

1. **Fold.** Lower case, split accented letters (NFD) and drop the marks, then `ł` to `l`, `ß` to `ss`, `ı` to `i`. NFD does not split those three. The same step runs on the query and on the searched text. **(detail)** `œ` to `oe`, `æ` to `ae` and `ø` to `o` are treated the same way.
2. **Split** into words at everything that is not a letter or a digit.
3. **Drop filler words** ("how", "to", "a", "my") in English and the language shown. If only filler words remain, keep them all.
4. **Match words.** Each query word must match the start of a word in the entry. For long words the last two letters may differ, so "images" finds "image". **(detail)** Long means 6 letters or more, so "video" does not become "vid".
5. **Allow one miss** when 3 or more words remain after step 3. Entries without a miss always come first.
6. **Rank** by where the words were found: label, then tool name, then search words, then description. With several words, the weakest place counts. For a tool entry its name is the label.
7. **Ties:** first the entry that has the query words in the typed order. "word to pdf" and "pdf to word" become the same two words after step 3, so both jobs show, and this rule puts the right one on top; the same goes for CSV and Excel **(detail)**. Then recent and favorite tools, as Ctrl+K does today, then list order **(detail: the same rule in all three boxes)**.

More details **(detail)**:

- **A tool's name alone gives no job links.** "pdf" matches every PDF job, so three of them would be random and would push PDF tools down. A job needs at least one query word that is not part of its tool's name.
- **The tool of a shown job is always among the tool results,** so a job link never stands above "No tool matches".
- **Part of a tool name still works as a last resort.** Today "konverter" finds "Bildkonverter". Matching only word starts would lose that. If nothing matches, words of 4 letters or more may match inside a tool name.
- The query is cut at 100 characters before matching.

## The three boxes

- **Shared result:** one function returns `{ jobs, tools }` for a query. Home, menu and Ctrl+K only draw it.
- **Home:** the job links sit between the search box and the tool grid, in a list with the caption "Go straight to". Each shows the tool's icon, the label and the tool's name. Side by side on a wide screen, stacked on a phone.
- **Menu:** the same links under the search box, icon and label only. While someone searches, the tools are one flat list in the shared order, without groups and without the Favorites block; grouped results could not keep that order **(detail)**. Enter opens the first result: a job link if there is one, otherwise the first tool. Escape still clears the box.
- **Ctrl+K:** up to 3 rows of the new kind "Job" with the tool's name as the hint, then tools. Pages and actions use the same matcher and come after the tools **(detail)**. The limit of 12 rows stays. The kind column gets wider (52 to 76 px) so "Aufgabe" and "Werkzeug" fit. A hint that does not fit next to a long label goes on a second line. Up to 480 px wide there is no kind column: a job has "Job" above its label, and the kind of the other rows is only in their name for screen readers.
- **Accessibility:** job links are real links in a list, 44 px high, with the shared focus ring, so a new tab works. The status text for screen readers also says how many job links there are.

## Opening a tab: `?do=<tab>`

- A job link is `/<tool>?do=<mode>`, for example `/pdf?do=sign`. The value is always one of the tool's fixed tab names, never typed text.
- The tab names of the first tools live in one list, `core/search/tabs.ts`. The pages take their `Mode` type from it and `Job.mode` is checked against it **(detail)**.
- A small helper in `core/search/` reads the value on the tool page. A known name goes through the page's own `setMode`, so it does what the tab button does: Audio, Archives and Spreadsheet do not switch while a file is being processed; the PDF tools and the Image toolkit switch and stop the work. An unknown, empty or repeated value is ignored.
- When the job's tool is already open, the link replaces the history entry instead of adding one. Otherwise Back would lead to the same page and look dead.
- In every case `do` is then removed from the address, without a new history entry. This goes through the router, not `history.replaceState`: otherwise the router would still think it is on that address and ignore a second click on the same link.
- The helper follows address changes, not only the first load, because Angular reuses the page when someone is already on that tool.
- **Audio needs a small change:** its Convert and Transcribe tabs show only after a file is chosen. The switch must show before that, or "Turn speech into text" would open a page that does not mention it.
- Files and text handed over from another tool work as before; those paths do not use `do`.

## Privacy and security

- Typed text stays in memory in the search box. It is never put in the address, the history, storage or stats.
- No new stats events or fields, so nobody can see which searches fail. The phrase table below is how we improve the list.
- No new permissions, dependencies, network requests or CSP changes. The privacy page does not change.
- `do` is untrusted input. It is only compared with the fixed list, never shown and never used as an object key.
- `security-reviewer` does a short pass on the `do` handling and on where the typed text goes.

## Tests

- **Phrase table** (`match.spec.ts`): phrase, language, expected first job or tool. It includes every phrase from the ticket (compress pdf, sign a pdf, shrink photo, trim video, word to pdf, heic to jpg), PDF to Word, several phrases in each of the 9 languages, English phrases with another language shown, and accents typed and left out (`ł`, `ß`, `ı`).
- **Matcher rules:** filler only, the last two letters, one miss with 2 and with 3 words, the rank order, both directions of Word and PDF and of CSV and Excel, tool name only, empty, symbols only, very long.
- **Completeness:** every job has a real, ready tool and an existing tab; ids are unique; every tab of the first tools has at least one job; every language has a label and words for every job, and filler words.
- **Same results:** for every phrase in the table, home, menu and Ctrl+K show the same jobs and tools in the same order.
- **`?do=`:** known, unknown, empty and repeated values; a name such as `constructor`; the address is clean afterwards and Back does not return to `?do=`; the same link twice; already on the tool; while the tool is busy.
- **Typed text:** after a search and a click, the address, history, storage and stats outbox do not hold it.
- **UI review:** home, menu and Ctrl+K at 1280, 390 and 320 px, five themes, German and Ukrainian, keyboard only.

## Build order

1. After #225 merges: it translates the home card descriptions, which the matcher searches, and edits the same files.
2. Not at the same time as #226 (home page on phones), because both change the home page. Since #226 the search box and the job links come before the info tiles on phones: after the introduction, and after Favorites and Recently used when the visitor has any (owner decision). Since #306 the search box and the file area come first everywhere, before Favorites and Recently used, and the info tiles stand after them on wider windows.
3. #227 will rename tools. The matcher reads names from the registry, so only words and phrase tests may need a change.

One PR with these commits: matcher and job list with tests; the three boxes; `?do=` and the tool pages; translations; docs (README search sections, the "Find a tool" step in the Guide, implementation notes here).

## Implementation notes

The matcher and the job list follow this note, with these changes found while running the phrase table:

- **Typed order counts before the place, for jobs only.** "convertir excel a csv" would otherwise open "Convertir un archivo CSV en Excel", whose label holds the verb. For tools the order in "Matcher" stands. A job's tool name counts like its search words, for the same reason ("convert" is in "Document converters").
- **The name of any tool gives no job links,** not only the job's own: "video", "json" or "convert video" with Enter must open that tool. A job still shows when it has the words in a better order, so "pdf to text" gives the PDF job although "Text to PDF" is a tool.
- **Jobs Morph cannot do** (`gap`) are hidden when a real job on the same tab fits all the words, so "pdf to text" does not also say "(no Word file)".
- **`must`**: words a job cannot do without, one of each group. The PDF jobs that list picture formats need "pdf", the Word jobs need "word" or "docx" (so "html to pdf" does not offer one), "Make a photo smaller" needs a word for resizing (so "png to jpg" goes to the Image converter), the HEIC job needs "heic", "heif" or "iphone", and the video jobs of the Audio converter need a word for sound, text or cutting (so "convert video" goes to the Video converter in every language). Where a language needs its own words they are under `search:<job id>:must`, and a test checks that they are among the job's search words too.
- **Plurals of short words.** "pdfs" and "jpgs" find "pdf" and "jpg": a word of 4 letters or more that ends in "s" also matches without it. Longer words are covered by the rule for the last two letters.
- **Names in Cyrillic.** "пдф", "ворд" and "айфон", also with a case ending, count as "pdf", "word" and "iphone".
- **Between tools in the same place**, the one with more query words in its name comes first, before the typed order. In German "video umwandeln" would otherwise open the Audio converter, whose description has both words in that order.
- **A job with a missing word** shows only when no tool or job has all the words, because the links stand above the tools.
- **Part of a tool name** is always searched (4 letters or more) and listed after the better matches. In German "konverter" matches words in two other descriptions, so "only when nothing matches" would have hidden "Bildkonverter".
- **Tab buttons.** `tabs.ts` holds the button texts too, and they are search words of their tool in English and the language shown, so "caviarder" or "zaczernij" finds the PDF tools. In the PDF tools and the Image toolkit they also lead to the job, except "Text & images", which is too general, and the Turkish "Düzenle", which starts the name of the image editor.
- **Typing variants.** All apostrophes are the same and separate words (l'image, PDF'yi). Inside a Ukrainian word they are dropped, so об'єднати is found with any apostrophe or none. İ, I, ı and i are one letter, and `ґ` is `г`.
- The video converter got the words "compress" and "smaller": it changes the size of a video, and "compress video" found nothing.
- **HEIC to PNG, WebP or PDF** gives the same job as HEIC to JPG: the first question is whether the browser can read the photo.
- **HEIC.** Chrome 159 on Linux reports no HEIC decoder (`ImageDecoder.isTypeSupported('image/heic')` is false), so the page shows its "This browser cannot read that image" message there. Safari and Firefox were not tested. The label keeps "(if this browser can)".
- **Translated words for tools without a job (#240).** The English extra words (`ALIASES`) had no counterpart in the other languages, so "comprimir vídeo" or "togliere lo sfondo" found nothing or an unrelated PDF job. Every tool without a job now has its own words in each language under `search:tool:<tool id>` in `jobs.ts`, in the same place as `ALIASES`. The video tool has them too, because making a video smaller is not one of its jobs, and so does the C# tool, because its job needs the name of the language and "run code" has to list all three sandboxes. No job links were added: these tools have one page, so a link would only repeat the tool below it. Words that go with a format name stand before and after it where two tools share it (JSON and YAML), because the typed order breaks ties. A test fails when a language lacks the words of such a tool or keeps those of a tool that needs none. The matcher compares word beginnings, so nouns that differ from the verb ("Hintergrundentfernung", "видалення") are listed for the background and video tools. The background tool also has the words for changing and blurring a background, which its page can do; English got "change", "replace" and "swap" in `ALIASES`. The translated words of the CSV editor leave out "excel", because its page cannot open .xlsx, and the spreadsheet tool has words of its own, so that "open excel" lists the spreadsheet tool first and "open csv" the CSV editor. Polish also got "skompresować" for the two jobs that make a PDF or a photo smaller, which had only the imperative. Known and unchanged, in every language: "xml to json" without a verb puts "JSON diff and SQL formatter" before the data converter, because "JSON" is in its name; "convert xml to json" gives the data converter first.
