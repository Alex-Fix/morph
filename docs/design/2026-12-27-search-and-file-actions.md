# Search, file actions and quick answers

Date: 2026-12-27 · Issues #306, #307, #308 · Status: approved 2026-12-27 (yes to all four decisions; mockup approved)

## What it is

Three phases, one PR each:

1. **#306**: search at the top of the home page, Enter opens the best match, a "Choose a file" area, actions for a file, a better Ctrl+K, typo tolerance.
2. **#307**: Ctrl+K takes dropped and pasted files, and pasted text.
3. **#308**: "10 km in miles" shows the answer in the search box.

No new dependency, network request, CSP origin, permission or stats event.

## Today (read in the code; searches run in memory)

- "notes" already finds "Write down the notes of a melody or a piano" first in all 9 languages. The home box ignores Enter; the menu and Ctrl+K do not.
- A file dropped on the home page opens `/open`, which lists tools, not tabs. There is no button, so phones cannot use it.
- `FileHandoff.send(tool, mode)` can name a tab, but only the photo tool reads it, and only for `ocr`.
- One wrong letter usually finds nothing.

## UI

Mockup needed: `search/02-file-actions.html` (home at 390 and 1280 px; Ctrl+K empty, with results, with a file). The owner sees it before the PR 1 code.

**Home**
- Order: introduction, search, "Choose a file", Favorites, Recently used, tools. The info cards stay above the tools on wide screens and last on phones.
- While searching, results come right below the box; everything else is hidden.
- Enter opens the first result: job link, else tool. Nothing opens while typing. Enter that confirms IME text is ignored. The first result shows a small "Enter" mark on devices with a keyboard.
- "Choose a file" is the shared `<app-file-drop>`. A drop anywhere on the page still works. On phones it is one row with a 44 px button that opens the system picker.

**After choosing a file (`/open`)**
- Heading "What do you want to do with it?", then the actions, best first. Each row: tool icon, action, tool name.

**Ctrl+K**

| State | What people see |
|---|---|
| Empty | Recent actions and tools, "Open a file", pages |
| Typing | Groups "Go straight to", "Tools", "Pages", "Actions"; icons; matched letters in bold |
| Typo | "Showing results for: speech to text", then the results |
| File held | Name, size, remove button, then its actions |
| Text held | "Pasted text · JSON · 12,345 characters", then tools; the text itself is not shown |
| Conversion | First row "10 km = 6.213711922 mi"; Enter opens the Unit converter filled in |

Typing, the remove button or closing the box forgets the held file or text.

## File type to actions

Rows reuse the job labels, or the tool name where there is no job, so almost no new text is needed.

| File | Actions, best first |
|---|---|
| mp3, m4a, wav, ogg, opus, flac | Notes · speech to text · convert · trim |
| mp4, mov, webm, mkv, avi | Convert · trim · get the sound · speech to text |
| gif | Convert to MP4 · Image to Base64 |
| png, jpg, webp | Make smaller · convert · crop · rotate · remove background · copy the text · remove location · to PDF · favicon · Base64 |
| heic, heif | "Open a HEIC photo (if this browser can)" |
| Several images | To PDF · convert many · compare (exactly two) |
| pdf | Make smaller · sign · split · fill in · get the text · pages · reorder · black out · merge |
| Several PDFs | Merge |
| docx | To PDF · to HTML |
| xlsx, xlsm, ods | Save as CSV |
| csv, tsv | Edit · to Excel · data converter (csv only) |
| json, yaml, toml, xml, html, css, sql | The same tools as today |
| md, txt | Compare or count · Text to PDF |
| srt, vtt, ass · svg · db, sqlite · zip, tar, gz · py, js, cs | Their own tool |
| Anything else, or a mix | Make a ZIP file |

"Make a ZIP file" is also the last row for every other file, except archives.

### Can the tab receive the file? (checked in the code)

| Tool | Today | Work |
|---|---|---|
| audio, video | File arrives, tab ignored | Set the tab before loading |
| docs | Arrives in Word to HTML | Set the tab; `wordpdf` also opens its panel |
| photo | Only `ocr` | Accept every tab. Several images need `pdf` first, or all but one are dropped |
| pdf | Always goes to the Merge list | Merge uses `addFiles`, the other tabs `openFile` |
| sheet | xlsx yes, CSV no | `create` uses `loadCsv` |
| archive | Open yes, Create no | `create` uses `addFiles` |
| imgedit | Takes nothing | New: edit and icons share one picture, compare fills its slots |
| batch | Takes nothing | New: `add(files)` |
| topdf | Takes nothing | New: takes text |
| image, bgremove, datauri, svg, csv, subtitles, sqlite | Yes, no tabs needed | None |
| json, yaml, data, query, format, types, text, python, javascript, csharp | Yes, as text | None |

## How it works

### Phase 1

- **Actions:** new `core/files/file-actions.ts`, plain data and `fileActions(files)`. Tools from `matchTools` that the table does not list come last. `RULES` stay as they are, so the extension's picker does not change.
- **Tab with the file:** pages read `takeWithMode` and compare the mode with the fixed list in `tabs.ts`. Unknown values are ignored.
- **Same tool already open:** the page is left and entered again without a history entry, as `core/help/help.ts` does. This moves to one shared helper for files and text. CSV and SQLite still ask about unsaved changes; on "no" the file is forgotten and nothing changes.
- **Enter:** `openFirst` in `app.ts` moves to `ToolSearch`, shared by home and menu.
- **Typo tolerance:** a correction step before the matcher; `match.ts` keeps its rules.
  1. The normal search runs. If any job, tool, page or action fits, nothing changes.
  2. Otherwise each word that is unknown to the index is replaced by the nearest known word (English and the language shown). The normal search runs again.
  3. Allowed: 1 wrong, missing, extra or swapped letter for 4 to 7 letters, 2 from 8 letters. Shorter words are never corrected. The first letter must be right.
  4. Words of pages and actions count as known. Otherwise "theme" becomes "them".
- **Ctrl+K:** groups are `role="group"` inside the listbox. The kind stays in each row's name for screen readers. Bold letters are text pieces, never `innerHTML`, and map back from folded text (ß, ł, accents). A match in hidden search words shows no bold.
- **Recent actions:** a new key `morph.recent-actions` holds up to 6 fixed job ids. Unknown ids are dropped on reading. "Clear" empties it too. It joins the settings backup and is not sent to the extension.

Typo prototype: the existing phrase table, longest word damaged in up to three ways, 1,273 queries in 9 languages.

| | Right result first |
|---|---|
| Today | 341 (27%) |
| With correction | 1,242 (98%) |

It took 0.4 ms per search on average and 4.5 ms at most on the development VM. Phones were not measured. Existing results cannot change, because the step runs only when there are none.

### Phase 2

- The dialog handles drop and paste itself and stops the event. Today an image pasted there can also load in the image tool behind it.
- "Open a file" and dropped files use the same `fileActions`. The palette keeps the files itself until an action is chosen.
- If the clipboard has both plain text and a file (a copy from Excel), the text wins.
- **Pasted text** is read from the paste event before it reaches the box:

| Pasted | Result |
|---|---|
| Recognised (JSON, JWT, Base64, colour, timestamp...) | Held; the matching tool first |
| A single http(s) link | Held; Make a QR code, Encode and decode text |
| Not recognised, over 100 characters or several lines | Held; all text tools |
| Not recognised and short, or a quantity such as "10 km" | Normal paste into the box |
| Over 2,000,000 characters | Not held; a message says it is too long |

- `MAX_QUERY` (100) stays: held text never goes through the search. `detect()` looks at 20,000 characters, and parses JSON only up to 200,000.
- The link check is separate from `detect()`: its kinds are part of the extension's stats names and protocol. Links are never opened or fetched.

### Phase 3

- `units.ts` moves from `tools/utils/` to `core/units/`; the tool imports it from there. Same factors, rounding and errors.
- `parseConversion` reads amount, unit, joining word, unit. "10 km" alone uses the usual target. No typo correction for units.
- "in" is a joining word and inches: "10 in to cm" and "10 cm in in" both work.
- "1.000 km" means 1,000 in German, Spanish, Italian, Portuguese and Turkish. The answer always shows the amount it understood.
- Unit words per language are under `search:unit:<id>`, for about 30 common units.
- Speeds are limited to km/h and mph at first, as in the current parser.
- The amount and unit go to the converter in memory, not in the address.
- The answer shows on the home page, in the menu and in Ctrl+K. The job and tool results below it do not change.

## Options considered

| Topic | Option | For | Against |
|---|---|---|---|
| Typos | **A. Correct words, only when nothing is found (recommended)** | Ranking untouched; 98% in the prototype | A wrong word next to two good ones stays ignored, as today |
| | B. Fuzzy matching inside `match.ts` | Covers every case | Changes ranking in 9 languages |
| | C. A search library | Ready-made | New dependency; loses the job rules |
| File actions | **A. Table plus tab in the handoff (recommended)** | File and tab arrive together | About 9 pages change |
| | B. Navigate with `?do=` | Audio, video and Word need no change | Wrong for PDF and several photos |
| | C. Tools only, as today | No work | Does not answer #306 |
| Ctrl+K files | **A. Actions inside the box (recommended)** | What #307 asks for | One more state in the palette |
| | B. Send to `/open` | Smaller | Leaves the box |

## Privacy and safety

- Typed text, pasted text and files stay in memory. They are never stored, sent, put in the address or in stats. Closing Ctrl+K clears them.
- A pasted token may be secret, so of text that is recognised or long only the kind and length are shown. A short password is not recognised: it goes into the search box and is visible there, like typed text.
- **Change to stored data:** `morph.recent-actions`, in this browser only, fixed names such as `audio-notes`. The privacy page must say so.
- Unchanged: stats allowlist, server, extension permissions and protocol, CSP, self-hosting.
- File names are shown as plain text. Each tool still checks the file itself.

## Accessibility and phones

- Ctrl+K keeps the combobox pattern, arrows, Home, End, Enter and Escape. The remove button is reachable with Tab.
- The status line announces the correction, the held file and the answer.
- 44 px targets, visible focus, five themes, forced colours. Bold is not the only sign of a match.
- Phones: no automatic focus, so the keyboard does not open by itself. Nothing needs dragging.

## Languages and docs to update

- 8 languages: roughly 12 new texts in PR 1, 8 in PR 2, 4 in PR 3 plus the unit words (about 240 short lists). The unit words are the largest part.
- README, Guide ("Find a tool", "Jump with the keyboard"), tour text, `/shortcuts`, privacy page (PR 1), and a pointer in `2026-12-22-search-jobs.md`.

## Testing plan

- All existing phrase, job and palette specs pass unchanged. Specs for the home page order change on purpose.
- Typos: damaged phrases in 9 languages; gibberish, "theme" and "mat" still give no correction.
- Every action: hand a real `File` to the real page, then check the tab and that the file arrived. Also with the tool already open, and with unsaved CSV and SQLite changes.
- Enter on the home page: job, tool, nothing found, IME.
- Bold letters with ß, ł, accents, Ukrainian and Turkish.
- Paste: every row of the table; image and text together; the page behind gets nothing.
- Secret test word: not in the address, history, storage or stats after paste, search and Enter.
- Units: every language, both meanings of "in", separators, below absolute zero; the answer equals the converter's.
- Browser: real drop, paste and picker; 320, 390 and 1280 px; five themes; German and Ukrainian; keyboard only.
- Bundle: before phase 3 the `main` file has 525.67 kB, 534.87 kB with the styles, so the initial warning at 500 kB is already crossed (the 477 kB written here first was a build of 23 December). The unit code is loaded with the first digit typed, and parts of the start code later (approved by the owner on 27 December).

## Decisions for the owner

1. On phones, put search and "Choose a file" before Favorites and Recently used? This changes the #226 decision. (Recommended: yes)
2. Remember recent actions in this browser, as fixed names? (yes)
3. Show the closest results when nothing matches, and let Enter open the first one? (yes)
4. Offer "Make a ZIP file" for every file, so no file is a dead end? (yes)

## Not built

- Actions chosen by reading the file's content, or running a job straight after the drop.
- Handover to the Markdown editor, the OpenAPI viewer or the checksum page.
- Currency conversion, maths, a copy button on the answer, typo correction for units.
- Drop or paste in the home and menu search boxes. A file can still be dropped anywhere on the home page.

## Not verified

- Nothing was tried in a browser. Tab handover was read in the code only.
- Pasting files in Safari and Firefox, and phone keyboards that insert the clipboard without a paste event. Such text would act as typed text, cut at 100 characters.
- Opening the file picker with Enter from the list in Safari.
- How screen readers read the groups and the bold pieces.
- Whether an older Morph version ignores the new key in a settings backup.
- Typo speed on phones.

## Implementation notes

Phase 1 (#306), built 2026-12-27. What differs from the text above, or was settled while building:

- **Tool names.** A tool's name alone still gives no job links (the rule of `2026-12-22-search-jobs.md`), so "pdf" shows the PDF tool first and no "Go straight to", unlike the picture in the mockup.
- **While searching**, the home page shows only the title, the box and the results. The introduction, the file area and the privacy section are hidden. A file can still be dropped anywhere.
- **`/open` for files** has the title "What do you want to do with it?". "Choose another file", or a drop, replaces the files. Shared text, and text or images from the extension, keep "Open with…" and the list of tools.
- **Several files.** Pictures: PDF, convert, compare (exactly two), ZIP. PDFs: merge first. Other mixes: a ZIP file only.
- **SVG** offers the SVG tool, not the photo tool, which cannot open it. A GIF offers "Turn a GIF into an MP4 video", the one new action name.
- **Typing mistakes.** When two known words are equally near, swapped letters win over a missing or extra letter, and that over a wrong letter ("josn" is "json", not "join"). In the phrase table 1,336 of 1,366 damaged queries (98%) give the right result first; a spec keeps this above 97%. When only pages or actions fit, the home page and the menu show no correction, because they do not list pages.
- **The shared helper** is `core/handoff/enter-tool.ts`. Leaving and entering goes through `/` without a history entry; the extension banner keeps the content it holds only when it started this step itself. Any other re-entry (Help, an action of a file), new files and newly shared text forget it, so "Put result back" cannot write something else into the page.
- **Ctrl+K, nothing typed:** at most 3 recent actions, then recent tools that have no action there, 6 rows together; then up to 4 favorites, "Open a file" and the pages. The other actions (themes, tour) appear when searched. Pages come before actions, as in the mockup. A page or action typed by its whole name ("open a file") comes first.
- **`.ts` files** are treated as text first: systems call them MPEG video by their ending.
- **Recent actions** are written by the job links, Enter, Ctrl+K and `/open`. Only actions that are also a job are remembered.
- **Tour:** its text does not mention Enter, because the tour never asks for a key that a phone does not have.

Phase 2 (#307), built 2026-12-27. What differs from the text above, or was settled while building:

- **Where the events are caught.** The dialog listens on the window, in the capture phase and only while it is open. A listener on the dialog itself would miss a paste while the focus is outside the box, and the tools listen on the document and the window.
- **The rules for pasted text** are in `core/palette/pasted-text.ts` (pure). Spaces and line breaks at the ends do not count, so a copied spreadsheet cell is still short text. Text of only spaces and line breaks does not win over a file.
- **A link** is handed over without the spaces around it, and wins over "URL-encoded text"; with percent signs in it, "Encode and decode text" opens on Decode.
- **Each tool stands once** in the list for text: for a regular expression the "Count" tab has no second row with the same name.
- **Short text pasted while the focus is not in the box** replaces what is in the box.
- **The window stays open until the tool has opened.** When a page with unsaved changes is not left, the tool cannot be loaded, or a file for a text tool is not text, the content is still in the window, the last one with the message of `/open`. The hand-over itself is forgotten, so no tool gets it later. "On "no" the file is forgotten" above still holds for `/open` and the home page.
- **"Open a file"** no longer goes to `/open`; that page is still used by the home page and the installed app.
- **The heading over the rows** is only for screen readers, as in the mockup.
- **Recent actions** are written only after the tool has opened. Tools for pasted text are not jobs, so they are not written there; the tool is in "Recently used", as after every visit.
- **The length** of pasted text is a label ("Characters: 41"), which needs no plural forms.
- **A tool that takes over 300 ms to open** shows "Opening…" on its row, and the status line says it.
- **Small windows:** only the name of a file is cut (two lines, one in a low window), never its size. Up to 480 px high the dialog uses the whole height and leaves out the line about the keys.
- **On touch screens** the box lets go of the focus when something is held, so the keyboard does not cover the rows.
- **"Text wins"** has one exception: text that is only the names of the files beside it. Some systems put those on the clipboard with a copied file, and then the file is held.
- **A hand-over under way can be cancelled.** Until the tool has opened, Remove, typing, closing the window, other content and another row stop the navigation and forget what was handed over. A tool that is already open and has been left by then starts again without it.
- **When a tool cannot be loaded** a line says so. Staying on a page with unsaved changes gives no message.
- **A text file with nothing in it** but a byte order mark opens the tool without text, as on `/open`.

Phase 3 (#308), built 2026-12-27. What differs from the text above, or was settled while building:

- **Units with words of their own:** 35, in `core/i18n/lang/<code>/units.ts`, with the joining words under `search:unit-join`. All other units of the converter are found by symbol and English name. Left out: speeds other than km/h and mph, fuel economy, and gradians, because "Grad" is a degree in German. "mW" and "Mb" give no answer, because the converter has no milliwatts and megabits.
- **"1,000 km"** is 1,000 km in English only. In the other eight languages the comma is the decimal sign, so it is 1 km. A text from the browser extension is read as before.
- **Numbers in the answer** are written as in the converter, with a point in every language.
- **Units without a short name that everybody knows** (cups, gallons, weeks, acres...) stand with their full name: "2 Cups (US) = 473.176473 mL".
- **While typing,** "10 km in" already shows the usual unit. "4k" and "3d" alone give no answer.
- **Below absolute zero** the line shows the converter's message instead of a result, and still opens the converter.
- **With an answer** there is no correction of typing mistakes and no "No tool matches". The jobs and tools below it are the same as without it.
- **Enter before the units have loaded** waits for them, and opens nothing when the text has changed meanwhile. After Enter in the menu the focus goes to the page that opened.
- **In Ctrl+K** the row has the kind "Answer" and no visible heading, as in the mockup.
- **Lazy start code:** the window of Ctrl+K, the help panel with its texts, the card of the tour and the greeting of the first visit are loaded when the page has settled. Until Ctrl+K has its window, a box with the same look stands in: typed text, the cursor, the arrow keys, Enter, and the last paste or drop go over to the real one. Pasted text is not shown there, because it can be a secret. The initial bundle went from 534.87 kB to 497.52 kB (estimated transfer 140.02 to 130.84 kB). The typo correction and the list of tools stay in the start code: the menu needs them.
- **An input method** (Android keyboards use one for Latin words too) delays that by at most a second.
- **A part that cannot be loaded** gives a message, and the next try loads it again. Chrome 159 fetches a failed script again, also when only a script it needs had failed; Safari and Firefox were not tried.
- **Help and the tour** say "Opening…" when they take over 300 ms. Help does not open any more when the person types, points or moves the focus meanwhile.
- **The bare word "degrees"** with a temperature scale means the other scale: "20 Grad in Fahrenheit" is 20 °C. With radians it is an angle, and alone it gives no answer.
- **When the converter does not open,** the text stays; Ctrl+K stays open, and a line says so when it could not be loaded, in all three places.
- **Privacy page:** unchanged. Nothing new is stored or sent, and what is typed still stays in memory.
