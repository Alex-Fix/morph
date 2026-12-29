# Extension: search that finds jobs, actions and your language

Date: 2026-12-29 · Issues #314, #315, #316 (one PR) · Status: approved by the owner 2026-12-29 (yes to all four decisions); built on `feat/ext-search`, in review · Builds on `2026-12-22-search-jobs.md`, `2026-12-22-extension-capture.md`, `2026-12-22-extension-qr.md`

## What it is

The address bar (`m`) and the popup use the website's search: jobs in any word order, three actions for the current page, words in nine languages. No new permission, dependency or network request.

## UI

The rows and the popup list keep their look.

- Order: actions, then up to 3 jobs, then tools; 5 rows in the address bar, 8 in the popup. An exact tool id or alias stays first.
- Actions: "Capture a region…", "Capture visible area", "QR code of this page".
- Row text: the label, then the tool name (job) or "on this page" (action). The first address-bar row says what Enter will do.
- Popup: Enter opens the marked row. The QR row is hidden on pages that are not http(s). The capture buttons stay.
- Hints: "Type what you want to do, for example merge pdf or screenshot"; "Search tools and actions" (the popup now says "Search, or paste an image or text", see `2026-12-29-extension-popup-paste.md`).

## How it works

- **Shared search:** the extension imports `web/src/app/core/search/search.ts` (plain TypeScript). A few type-only fixes there; behaviour unchanged. `tools.json` stays for its short aliases.
- **Languages:** `build.mjs` takes the texts the search uses from the website's dictionaries and adds them, as one JSON message per language, to `dist/_locales`. The build fails on a missing text. `chrome.i18n` answers at once, which the side panel gesture needs. Action words are three new messages. "компрес" is added to the website's Ukrainian words.
- **Jobs** open `/<tool>?do=<tab>`, fixed names only, added to `protocol.md`; unknown names are ignored.
- **Enter in the address bar**, first rule that fits (the single-word rule in 2 and the order of 3 and 4 were changed with the owner's approval, 2026-12-29):
  1. One word that is an id or alias, or the start of one: that tool.
  2. Every word fits an action or job: open it ("qr code" alone is not the page action). An action needs whole words, or a start of at least 5 letters with at most 2 missing, so "cap" or German "bild" captures nothing. A single word opens a job only if no other job fits it, or if just one job has it in its label or `must` words: "unzip" and "sign" do, "picture" and "page" do not.
  3. Two or more words that all fit a tool: that tool ("text to pdf", "jpg to png").
  4. First word is an exact id or alias: that tool, the rest as text ("jwt eyJ…"). When the rest has symbols the search would drop ("html <a></a>", "hex #") or no word at all, this comes before rule 2.
  5. Otherwise Morph's picker gets the text.
  Rules 2 and 3 never apply over 100 characters or with line breaks. Of the website's 490 test phrases, 11 open something else than the website's first result (52 before the change). A chosen row returns a fixed id.
- **Actions:** `activeTab` (plus `scripting` for the region), one API callback before Morph opens. One exception: a region capture when the sleeping worker forgot the tab and the page refuses the picker is two callbacks deep, so the browser refuses the panel and Morph opens in a tab. Alt+Enter opens a tab (captures follow "Open in"); Chrome reports Shift+Enter as a plain Enter.

## Options

- **A (recommended):** import the search, generate words at build time. No drift; a website change can break the extension's CI. Size: +28 KB in `background.js` and `popup.js`, 23 to 34 KB of words per language (198 KB total, ~67 KB zipped).
- B: commit a generated file checked by a test (~200 KB of generated text in the repo).
- C: mirror by hand (two matchers, nine word lists).

## Privacy

No permission change. The page address is read for the QR action only when chosen, and checked again by `isQrAddress`. What is typed is not stored as a search. Text that is handed to a tool or to the picker is kept like any other handed-over text, until Morph takes it (about two minutes at most).

## Docs

`_locales` (9), `extension/README.md`, `README.md`, `protocol.md`, store listing, dashboard and privacy texts, website privacy page (9).

## Tests

Ticket phrases and the website's phrase table in nine languages; every Enter rule; generated messages and regional variants; handlers (one callback, blocked and non-web pages); `manifest.test.ts` unchanged; headed Chrome with real keys; popup keyboard, German, Ukrainian, light and dark.

## Decisions for the owner

1. Enter opens the best match when every word fits? (yes)
2. Enter on "screenshot" starts the region picker? (yes)
3. Follow the browser's language, no new setting? (yes)
4. Tool names translated in popup and address bar? (yes; right-click menu stays English)

## Not built

Typo correction, a language setting, full-page capture, translated right-click menu. Unit answers (#319) followed in `2026-12-29-extension-unit-answers.md`; they come before the Enter rules above.

## Checked before building (Chrome 159, Linux, real input)

- Enter in the address bar grants `activeTab`: actions ship in both places. On `chrome://` pages `executeScript` is refused but `captureVisibleTab` works.
- A 34 KB message reads correctly, in the worker too. `getMessage` treats `$` specially, and doubling it is not enough: Chrome refuses the whole extension for a message with `$$NAME$$`. So the build writes `$` as the JSON escape `\u0024`, and a test compares the round trip.
- After an address-bar Enter the focus stays in the address bar, so the first Escape does not reach the region picker. When the page lacks focus the picker's hint says "Drag to select. Click the page, then Escape cancels" (new message, nine languages).

Not verified: re-choosing a job with its panel open; Edge, Brave, Windows, macOS.

## Build split

extension-developer probe → web-developer (type fixes, "every word fits" helper, Ukrainian words) → extension-developer (build step, Enter rules, actions, popup; a commit per ticket) → i18n-docs → code-reviewer, tester, security-reviewer, ui-reviewer → release-ops after "merge".

## Implementation notes

- Code: `extension/src/finder.ts`, `actions.ts`, `names.ts`, `search-words.mjs`; actions run through `onPageAction` in `handlers.ts`.
- The popup's result count reads "Results: n", and the address bar's picker row "Choose a tool in Morph for …".
- The "QR code of this page" row is hidden on non-web pages in the popup only. The address bar offers it everywhere; the address is refused there and Morph says there was nothing to open.
- The settings page's QR note now names the address bar and the popup.
- `npm run watch` builds the search words once, at start.
