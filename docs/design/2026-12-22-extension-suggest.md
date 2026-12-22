# Extension: smart suggestions for the incoming selection (design note)

Date: 2026-12-22 · Issue #197 · Builds on `2026-12-21-browser-extension.md` (mockup `04-incoming-selection.html`), `extension/protocol.md` and the sync note. A short note instead of new mockups: the picker on the Open page and the "Choose another tool" sheet already exist; the only visible change is a label on the first row.

## What it is

When text arrives from the extension without a tool named ("Open in Morph…"), the picker says what the text looks like and lists that tool first, with a small label ("Looks like JSON"). The same list is used for text shared to Morph (`/open?text=`) and by the banner's "Choose another tool". A tool named by the extension still opens at once, as before. Nothing changes in the extension or in `protocol.md`.

| Looks like | First row | Opens with |
| --- | --- | --- |
| JSON | JSON formatter | the text |
| JWT | Hash, Base64 & JWT | JWT mode (existing) |
| Base64 | Hash, Base64 & JWT | Base64, decode (existing) |
| URL-encoded text | Encode & decode | URL, decode (new `url-decode`) |
| Unix timestamp (10 or 13 digits, 2000 to 2050) | Time & cron | the Time tab, text in the box (new) |
| Colour code (`#rgb`, `#rrggbb`, `rgb()`, `hsl()`) | Color | the text in the box (new) |
| Cron expression (exactly 5 fields, or `@daily`...; a 6-field one is not labelled) | Time & cron | the Cron tab (new) |
| Regex (`/pattern/flags`, or `^...$`) | Text tools | the Regex tab, pattern and flags set (new) |
| CSV (2 or more lines, same number of separators) | Data converter | the text, format guessed by the tool |
| XML | Data converter | the text |
| Number with a unit (`5 km`, `72 °F`) | Everyday utilities | Units, number and unit set, a usual target unit (new) |

## Where the code is

`web/src/app/core/detect/detect.ts` (pure, no Angular, no DOM) has `detect(text)` and `splitRegex`. It replaces `looksLike` in `extension-protocol.ts` (which only knew JSON and JWT). `core/extension/tool-map.ts` maps each kind to a tool and a setting (`SUGGESTED`) and `pickerRows` puts that row first, once. `core/extension/suggest-tag.ts` is the label (one literal per text, so the dictionary test sees every key). The receiving tools (Time, Color, Everyday utilities, Text tools, Encode) take the text from `Handoff` the way the others do. Older Morph builds never get a `mode` they do not know, and a tool that does not know a mode ignores it.

## Rules

- **Cheap and bounded.** Only the first 20,000 characters are inspected. The short shapes (colour, timestamp, unit, cron, regex) are tested only when the whole text is at most 300 characters, so a long text is never one of them. JSON is parsed in full up to 200,000 characters; above that only its start and end are compared. Every pattern is anchored and has no nested or overlapping quantifier. A regex is only compiled, never run. Tests feed 5 MB of every shape and a set of strings built to cause backtracking, and require a fast answer.
- **False positives are the main risk**, so each detector is strict and each has "looks like it but is not" cases in `detect.spec.ts` (hostnames are not JWTs, plain long words and kebab-case names are not Base64, a phone number or a date is not a timestamp (an unpunctuated 10-digit number between 2000 and 2050 is read as a timestamp, so a US phone number written without separators can be labelled one), an ISO date or `12 m/s` is not a unit, `/usr/bin/` and `C:\dir\sub` are not regexes, prose with commas is not CSV, HTML is not XML). A wrong guess costs one label and a different first row; the rest of the list is unchanged.
- **Local and content-free.** Detection runs in the page on this device. Nothing is sent. The statistics event of a handoff keeps its shape (tool, converter, `txt`, size band); when the person takes the suggested tool the converter is `extension-suggest-<kind>` (for example `extension-suggest-json`) instead of `extension-handoff`. The kind is one of eleven fixed words, never derived from the content beyond that choice.
- **Accessibility.** An always-present polite live region (`role="status"`, visually hidden, so it does not move anything) says "Looks like JSON. Suggested first: JSON formatter" when the rows appear. The label is also part of the row's text. The first row is the first tab stop of the list (DOM order, no `tabindex`, nothing `[disabled]`). Rows keep the 56 px height; the label wraps instead of overflowing (at most half the row) and the row grows in long languages (German, Ukrainian at 320 and 400 px wide were checked). Colours are the existing pill tokens, checked in all five themes.
- **Translations.** The ten new hints and the live-region sentence are in all eight non-English dictionaries, and so is the privacy paragraph.

## Decisions for the owner

- UUID is not suggested: Morph has no tool that takes a UUID as input (the UUID tool only generates), so the suggestion would drop the text. Add a UUID inspector first if it is wanted.
- A 10-digit number between 2000 and 2050 is called a timestamp; a US phone number without separators can match. The label is the only effect.
- CSV and XML go to the Data converter; the CSV viewer takes files, not text.
- Not tested: the real extension talking to this Morph (a stand-in `chrome.runtime` was used in headless Chrome), and screen reader output (the live region text was read from the DOM only).
