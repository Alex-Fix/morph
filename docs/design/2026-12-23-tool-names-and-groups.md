# Plain tool names, job-based groups and ordering (design note)

Date: 2026-12-23 · Issue #227 · From the #206 UX audit. Builds on `2026-12-22-search-jobs.md` (#224).

**Status:** approved by the owner (2026-12-23, all recommendations). Built in #227; what differs is under "Implementation notes".

## What it is

- Five groups by job replace Convert, Edit, Inspect, Generate and Secure.
- Everyday tools come first, developer tools last.
- 28 of the 39 tools get a clearer name, and 20 get a new description with examples.
- The four image tools say what each one does.
- No tool is added, removed or merged. **No route, tool id, tab name or job id changes.** Links, favorites, recent tools, settings backups, stats and the extension contract all use ids, so they keep working.

## Groups and order

| # | Group | Tools, in order |
|---|---|---|
| 1 | Photos and images | `photo`, `image`, `imgedit`, `bgremove`, `batch`, `svg` |
| 2 | PDF and documents | `pdf`, `docs`, `topdf`, `sheet`, `csv`, `archive`, `markdown` |
| 3 | Video and audio | `video`, `audio`, `subtitles` |
| 4 | Everyday | `utils`, `qr`, `text`, `crypto` |
| 5 | Developer | `json`, `data`, `yaml`, `format`, `query`, `types`, `hash`, `encode`, `time`, `ids`, `gen`, `color`, `curl`, `openapi`, `datauri`, `sqlite`, `javascript`, `csharp`, `python` |

PDF shares a group with documents. On its own it would hold only two tools.

## Naming rules

1. **Everyday tools say what you do:** "Resize a photo". Developer tools keep the noun developers search for: "JSON formatter".
2. **In a tool with job links, the name covers only its first tab.** Other tabs are in the description and the job links. This keeps the #224 job links working.
3. **At most 32 characters in English.** The page title adds 33, and `seo.spec.ts` allows 65. Other languages: the full title may have 75.
4. **Descriptions are 60 to 200 characters** (tested), with an example first. They do not say "nothing is uploaded", because short ones get that sentence added in search results.
5. **A tool name is never the same text as a job label,** or search shows it twice.

## Names and descriptions

Current descriptions are shortened here; the full text is in `tool-registry.ts`. "Keep" means no change.

### Photos and images

| id | Name now | Proposed name | Description now (short) | Proposed description |
|---|---|---|---|---|
| `photo` | Image toolkit | **Resize a photo** | Resize and compress, remove hidden data, images to PDF, OCR | Make a photo smaller for e-mail. Also removes hidden location data, turns photos into one PDF and copies the text out of a picture. |
| `image` | Image converter | **Convert an image** | Convert between PNG, JPEG and WebP | Change a picture to JPG, PNG or WebP, for example a PNG screenshot to JPG. |
| `imgedit` | Image editor | **Crop or rotate an image** | Crop, rotate, flip, favicon pack, compare | Crop, rotate or flip a picture. Also makes website icons (favicons) and compares two pictures. |
| `bgremove` | Background remover | **Remove background** | Cut the subject out with a small AI model; transparent, color or blur | Cut out a person or product and save it with a transparent, blurred or colored background. The AI model runs on this device. |
| `batch` | Batch image converter | **Convert many images** | Convert and shrink many images, one ZIP | Convert and shrink up to 200 pictures at once and get them back as one ZIP file. |
| `svg` | SVG optimizer | **Make an SVG smaller** | Remove editor data, comments and extra digits | Make an SVG logo or drawing smaller by removing hidden editor data, and compare it with the original. |

### PDF and documents

| id | Name now | Proposed name | Description now (short) | Proposed description |
|---|---|---|---|---|
| `pdf` | PDF tools | Keep (nine jobs, no single verb fits) | Merge, split, reorder, compress, sign, redact, forms, text, page images | Merge, split, sign or shrink a PDF, fill in a form, black out text, reorder pages, or save pages as text or pictures. |
| `docs` | Document converters | **Convert a Word file** | Word to PDF or HTML, Markdown to HTML, CSV and JSON | Turn a Word file (.docx) into a PDF or a web page (HTML). Also turns Markdown into HTML and converts between CSV and JSON. |
| `topdf` | Text to PDF | Keep | Markdown or plain text into a PDF | Paste text or notes and save them as a clean PDF, with your choice of page size, font and page numbers. Markdown works too. |
| `sheet` | Spreadsheet | **Convert an Excel file** | .xlsx and .ods to CSV or JSON, CSV to .xlsx | Open an Excel (.xlsx) or OpenDocument (.ods) file and save a sheet as CSV or JSON, or turn a CSV file into Excel. |
| `csv` | CSV viewer and editor | **Edit a CSV file** | Large CSV as a table, edit, download | Open a large CSV file as a table. Sort and search it, change cells, rows and columns, then download it. |
| `archive` | Archives | **ZIP files** | Open ZIP, TAR, TAR.GZ, GZ; pack ZIP or TAR.GZ | Open a ZIP file and take files out, or pack your own files into one. Opens TAR, TAR.GZ and GZ files too. |
| `markdown` | Markdown editor | Keep | Live preview, toolbar, .md or HTML, HTML to Markdown | Write formatted text in Markdown with a live preview, save it as .md or HTML, or turn HTML back into Markdown. |

### Video and audio

| id | Name now | Proposed name | Description now (short) | Proposed description |
|---|---|---|---|---|
| `video` | Video converter | **Convert a video** | Change format or size, or trim | Change a video to MP4, WebM or GIF, make it smaller, or trim it to the part you want. |
| `audio` | Audio converter | **Convert audio** | MP3, M4A, OGG, FLAC, WAV; trim; sound from video; speech to text | Turn a sound file into MP3, M4A, OGG, FLAC or WAV, trim it, take the sound out of a video, or turn speech into text. |
| `subtitles` | Subtitles | **Fix or convert subtitles** | SRT, WebVTT, ASS; timing; encoding; edit lines | Fix subtitles that run early or late, convert them between SRT, WebVTT and ASS, and edit the lines. |

### Everyday

| id | Name now | Proposed name | Description now (short) | Proposed description |
|---|---|---|---|---|
| `utils` | Everyday utilities | **Unit converter** | Units, password, number bases, placeholder text | Convert miles to kilometers, pounds to kilograms and other units. Also makes strong passwords, changes number bases and creates placeholder text. |
| `qr` | QR code | **Make a QR code** | Text or link into a QR code, PNG or SVG | Turn a link or text into a QR code to scan with a phone. Save it as PNG or SVG. |
| `text` | Text tools | **Compare or count text** | Compare, regex, case, count, Unicode, test data, tables | See what changed between two texts, count words, or change upper and lower case. Also tests regular expressions and shows hidden characters. |
| `crypto` | Crypto helpers | **Encrypt text and get 2FA codes** | Checksum, encrypt text, certificate, 2FA codes | Lock text with a password, get 2FA sign-in codes (TOTP), check a download against its checksum, or read a certificate. |

"Crypto" also reads as cryptocurrency, so it goes.

### Developer

All 19 descriptions stay as they are.

| id | Name now | Proposed name | Description (kept, short) |
|---|---|---|---|
| `json` | JSON formatter | Keep | Pretty-print or minify, catch errors |
| `data` | Data converter | **Data format converter** | JSON, YAML, TOML, XML, CSV |
| `yaml` | YAML ⇄ JSON | **YAML to JSON and back** | Convert both ways, errors point to the line |
| `format` | Formatters & JSON diff | **JSON diff and SQL formatter** | Compare JSON, tidy SQL, HTML, CSS |
| `query` | JSON query | Keep | JSONPath and jq |
| `types` | JSON to types | **JSON to code types** | TypeScript, C#, Go, Python and more |
| `hash` | Hash, Base64 & JWT | Keep | SHA hashes, Base64, URL encoding, JWT decoder |
| `encode` | Encode & decode | **Encode and decode text** | URL, HTML entity, Unicode, hex |
| `time` | Time & cron | **Timestamps, time zones and cron** | Unix time, zones, read a cron expression |
| `ids` | UUID & ULID | **UUID and ULID generator** | One or a thousand at a time |
| `gen` | JWT, cron & mock data | **Test data, JWT and cron builder** | Test JWT, cron schedule, fake rows |
| `color` | Color | **Color codes and contrast** | HEX, RGB, HSL, OKLCH, WCAG, image colors |
| `curl` | curl converter | Keep | curl to code, or build a request |
| `openapi` | OpenAPI viewer | Keep | Browse an OpenAPI or Swagger document |
| `datauri` | Base64 image (data URI) | **Image to Base64 (data URI)** | Image to data URI and back |
| `sqlite` | SQLite | **SQLite database viewer** | Browse, SQL, edit, export |
| `javascript` | JavaScript sandbox | Keep | Run snippets, time limit, Stop |
| `csharp` | C# sandbox | Keep ("Run C#" would hide the job link "Run C# code") | Compile and run snippets |
| `python` | Python sandbox | Keep | Run snippets, time limit, Stop |

## UI

- **Menu:** the same collapsible groups, with new names and order. They still start closed.
- **Home:** with an empty search box, the cards stand under the five group headings instead of in one flat grid. The cards keep their look. Search results stay one flat list.
- **Tool pages:** the heading is the new name.
- **Home info cards:**
  - "Conversion runs locally with WebAssembly and web workers. There are no accounts and no ads." becomes "Your browser does the work, not a server. There are no accounts and no ads."
  - "Images, PDFs, video, JSON, CSV, developer and text tools, with more to come." becomes "Photos, PDFs, video, documents and tools for developers."
- **Technical notes inside developer tools** (jq, the JavaScript engine) stay. They are for that audience.
- **Mockup:** not needed; it uses existing styles. The PR shows screenshots at 1280, 390 and 320 px.

## How it works

- **Registry (`core/tools/tool-registry.ts`):** new `GROUPS`, `group`, names, descriptions and line order. Menu, home, Ctrl+K, search ties, offline page and SEO lists all follow it. Each tool stays on one line, because `scripts/seo-lib.mjs` parses it that way.
- **Names typed elsewhere:**
  - the `h1` of the tool pages
  - "Send to…" labels in `core/handoff/handoff.ts`
  - `pages/guide/guide.ts` and the offline, shortcuts and privacy pages
- **Existing bug to fix here:** the Guide step "Convert a file" says "Image toolkit" but links to `/image`. It should say "Convert an image".
- **SEO:**
  - `category()` in `seo-lib.mjs` tests the old group names and must map the new ones. Otherwise every tool silently becomes a utility.
  - Suggested mapping: Developer to `DeveloperApplication`; photos and video to `MultimediaApplication`; the rest to `UtilitiesApplication`.
  - Addresses stay. Titles and descriptions change, so search engines will show the new text after they visit again.
- **Help:** steps are stored by id and mostly describe tabs, so few change. Check them for old names.
- **Search:**
  - Jobs and tab names stay.
  - Words that leave a name or description go into `ALIASES` ("toolkit", "batch", "optimizer", "archives", "spreadsheet", "encoding"), so old English names still find the tool.
  - Old translated names are not kept as search words; that fits #240.
- **Extension:**
  - `tools.json` gets the new names and order.
  - The menu title "Open in $TOOL$" becomes "Open “$TOOL$”" in all nine locales. The tool name stays English there, as decided in #196.
  - In the address bar, the start of an alias opens a tool, and the start of a name is only a suggestion. Otherwise `m edit` would open the CSV tool, and `m backg` would no longer open the background tool. Nouns from old names become aliases.
- **Old and new versions together:** messages carry ids only, so the protocol version stays 1. An older installed extension shows old names until its next store update, and every entry still opens the right tool.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| **A. Verbs for everyday tools, nouns for developer tools (recommended)** | Clear for both audiences; job links keep working; 19 descriptions stay | Two styles; "Resize a photo" and "Unit converter" do not name all their tabs |
| B. Verbs everywhere, names list all jobs ("Convert or trim a video") | One style; more visible while browsing | Hides job links from #224 unless the matcher changes too; long names; weaker for developer searches |
| C. New groups and descriptions only, names stay | Smallest change | The image tools stay hard to tell apart; does not do what the ticket asks |

B needs a matcher change in an approved design, and phrase tests again in nine languages.

## Privacy and safety

- No change to what is stored or sent. Stats record the tool id, not the name or group.
- No new dependency, permission, network request, CSP origin or storage key.
- The privacy page gets new tool names only. Its meaning stays the same.

## Languages and docs to update

- **Web, 8 languages:** 28 names, 5 groups (Developer already exists), 20 descriptions, 2 info cards, and texts that quote a name. Files: `shell.ts`, `tools/cards.ts`, `tools/guide.ts`, `offline.ts`, `privacy.ts` and `core/seo/lang/<code>.json`. Remove unused old keys.
- **Translations follow rule 2 too.** German "Foto verkleinern" as a name would hide that job link; "Fotogröße ändern" does not. German uses "Sie".
- **Docs:** README (tool table, groups, sidebar), `extension/README.md`, `docs/extension-publishing.md`, a line in `2026-12-22-search-jobs.md`, and the naming rules in the `seo-discoverability` skill.
- **Store listing:** it names no renamed tool. Check it, but no change is expected.
- Older design notes and mockups keep the old names as history.

## Testing plan

- **Phrase table:** every #224 phrase must give the same first result. No expected value may be changed to make a name fit.
- **New tests:**
  - every tool page's `h1` equals its registry name
  - every group has a tool, and tools of a group stand together
  - no tool name equals a job label, in any language
  - every group maps to a chosen SEO category
  - `tools.json` has the registry's order
  - favorites and recent ids saved before the change still load
- **Tests that quote old names:** palette, SEO, banner, tool map, open page, search boxes, home page, and the extension's sync and omnibox tests. The "konverter" example needs another word.
- **Commands:** the full web set and `npm run check` in `extension/`.
- **UI review:** home, menu, Ctrl+K and a few tool pages at 1280, 390 and 320 px, five themes, German and Ukrainian, keyboard only.

## Build split

Start after #226 merges. Do not run it alongside #231 (sidebar). One PR:

1. `web-developer`: registry, groups, home headings, headings and labels, SEO category, search words, English texts, tests.
2. `i18n-docs`: the 8 languages, SEO files, privacy page, READMEs and docs. `web-developer` fixes search words where a phrase fails.
3. `extension-developer`: `tools.json`, menu title in 9 locales, address-bar rule, tests. Can run alongside step 2.
4. In parallel: `code-reviewer`, `tester`, `ui-reviewer`. `security-reviewer` is not needed, unless the build touches messaging, storage or permissions.
5. `release-ops`, only after the owner says "merge".

## Decisions for the owner

The owner answered yes to all of them on 2026-12-23.

1. Use the five groups in this order: Photos and images, PDF and documents, Video and audio, Everyday, Developer? (recommended: yes)
2. Keep PDF in one group with documents, not on its own? (yes)
3. Keep all 19 developer tools in one group? (yes)
4. Name the image tools "Resize a photo", "Convert an image", "Crop or rotate an image" and "Convert many images"? (yes)
5. Use "do this" names for everyday tools and keep nouns for developer tools? (yes)
6. Keep the name "PDF tools"? (yes)
7. Rename "Everyday utilities" to "Unit converter", with passwords only in the description and search? (yes)
8. Rename "Crypto helpers" to "Encrypt text and get 2FA codes" and list it under Everyday? (yes)
9. Approve the other names and descriptions in the tables? (yes)
10. Show group headings on the home page? (yes)
11. Change the extension menu to: Open “Resize a photo”? (yes)
12. Let the new extension names wait for the next store update, without a special release? (yes)
13. Build this after #226? (yes)

## Not built

- Merging "Convert an image" and "Convert many images" into one tool.
- Making Word to PDF the first tab of "Convert a Word file". Today Word to HTML opens first.
- Separate "make a password" or "speech to text" tools.
- Translated tool names in the extension.
- Translated search words for tools without a job (#240). Built later, see the end of `2026-12-22-search-jobs.md`.
- Any change to routes, ids, icons or colors.

## Not verified

- The phrase table was not run with the new names. The English names were compared with the English phrases by reading the matcher code.
- Translated names do not exist yet. Their length and effect on search are unknown.
- The effect on search engine ranking is unknown.
- No user has tested the names.
- Whether a store version of the extension is already public was not checked. The code still has `STORE_LISTING_LIVE` off by design until then.

## Implementation notes

Built in #227. The names, descriptions, groups and order are the approved ones. What was settled or found while building:

- **Naming rule 2 also covers single words and mixed languages.** Search compares what is typed with the English name and the translated name together, so French "Recadrer ou pivoter une image" hid the job link for "recadrer l'image" (the English name has "image"). The French name uses "Rogner", like the tab. Polish, Portuguese and Ukrainian use a verb for "crop" that is not their verb for "trim", so "Przytnij", "Cortar" and "Обрізати" alone still show the trim jobs. German, Spanish, French, Italian and Portuguese avoid the noun of the job label where they can. Turkish avoids "şifrele", which would hide the password job.
- **One job link gives way:** "Convert units" (and Portuguese "Converter unidades") now finds the tool "Unit converter" itself, because both words are in its name. Units are its first tab, so people land in the same place. A test checks that the text of every other job link still leads to that job first, in all nine languages.
- **Single verbs that start a tool name** ("compare", in Spanish and Turkish also "crop", which is the same word as "trim") now give tools and no job links. The matcher was not changed. All phrases of the #224 table keep their first result; no expected value was edited.
- **Home:** the groups are third-level headings under "All tools". While searching, the results are one flat list as before.
- **Search words:** the words that left names and descriptions are in `ALIASES`. Polish and Portuguese got their word for "spreadsheet" in the hidden words of the two Excel jobs, because it came from the old tool name.
- **Extension:** the order of a match is now id, alias, start of an id, start of an alias, start of a name. The popup search uses the same order. New aliases: toolkit, remover, optimizer, documents, spreadsheet, archives, formatters, utilities. A word that is an alias of two tools opens the one that is first in the list, and the new order would have changed three of them: "sql" and "hex" now belong to SQLite and Color alone, so they open the same tools as before, and "diff" now opens "Compare or count text" instead of the JSON diff, which is still suggested. "converter", "editor" and "helpers" fit several tools or none and were left out.
- **Unused texts removed** from the dictionaries: the old group names (Inspect, Generate, Secure) and three older ones (Documents, Media, Utilities).
- **The "at least 60 characters" rule** is tested for everyday tools only: "Compare two JSON documents, and tidy up SQL, HTML and CSS." has 58 and was to stay.
