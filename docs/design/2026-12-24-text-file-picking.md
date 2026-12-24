# File picking and the "is it text?" check in text and developer tools

Date: 2026-12-24 · Issue #263 · Status: approved by the owner on 2026-12-24 (all recommended answers)

## What it is
- One small file button that also takes drops: JSON, Markdown (both modes), SVG, OpenAPI, Text to PDF, Hash, Checksum check.
- One check for files that must be text. A photo or PDF is refused and the text on the page stays.
- The same check on the Open page ("Open with", home page drop).
- No new tool, route, limit or file type.

## Problems today (from reading the code, not run)
| Problem | Where |
|---|---|
| Binary file fills the text box with garbage | JSON, Markdown, SVG, OpenAPI, Open page |
| Dropped file not handled, browser may leave Morph | all seven |
| File link not reachable by keyboard | JSON, SVG, Hash |
| Same file cannot be chosen twice | JSON, Hash, Checksum |
| Read error not shown | JSON |
| Refused file hides or throws away the good result | SVG, Text to PDF |
| Slow older file can replace a newer one | JSON, Markdown, SVG, OpenAPI, Text to PDF |

## UI
The button stays where it is (no large zone). Drag highlights the input box; opening is announced; a refusal shows "{name}" was not opened + reason (not text, empty, too large, could not be read) and leaves text, settings and result. Broken but readable files still open. File endings are not checked. 44 px on touch.

## How it works
- `shared/file-drop.ts` gets a `compact` input (button, message, screen-reader line).
- New `core/files/text-file.ts` `readTextFile(file, limit)`: empty and size, first 32 KB through `looksBinary`, then the rest.
- Text tools use it inside `FileCheck` (newest wins) with `rejectedFileText`; SVG also for handed-over files.
- Hash and Checksum get the button and drops, no text check.
- Markdown (Write) and Text to PDF ask before replacing changed text, after the file passed.
- The Open page uses `readTextFile` before passing text on.

## Options
A. Text check only: smallest, leaves drops, keyboard and lost results. **B. Compact shared component plus one reader (recommended)**: one behaviour; changes a component 15 tools use. C. Large drop zone: pushes the text box down.

## Privacy, languages, docs
Files stay in the tab; no new storage, request, CSP, permission or dependency; no names in stats; no protocol change. Shared texts move to `tools/common.ts` (8 languages); README, angular-conventions, Help check.

## Testing
`readTextFile` cases (PNG, PDF, ZIP, UTF-16, empty, large, unreadable, Cyrillic, cut character, large not read whole); compact component; page specs (bad first, bad after good, good after bad, two quick choices); the replace question; Open page; stats; Playwright drops and keyboard; UI review 320 to 1280 px.

## Decisions for the owner
1. Keep the small button and also allow drop anywhere? (yes)
2. Refuse a photo or PDF, say why, change nothing? (yes)
3. Still open a text file with mistakes? (yes)
4. Ask before replacing your own text, in Markdown and Text to PDF only? (yes)
5. Include Hash and Checksum, accepting any file? (yes)
6. Also check files from "Open with" and the home page? (yes)
7. Leave Colors picture button, signature picture and "Load settings file" for a new Backlog ticket? (yes)

## Not built / not verified
No new file buttons elsewhere, no sandbox or SQLite import changes, no UTF-16, no JSON size limit. Not verified: browser behaviour on drops, Safari and Firefox, PDFs with a long plain-text start, very large JSON, 320 px fit.

## Build split
One PR: web-developer (reader, compact component, then the tools), i18n-docs, code/test/security/UI reviews, release-ops on "merge".

## Implementation
- `shared/file-pick.ts` (`FilePick`) holds what the seven tools and the Open page share: the `FileCheck`, the name, the message and bringing the message into view.
- `readTextFile` also refuses a file that starts with `%PDF-`, because a PDF can begin with a long stretch of plain text.
- Hash and Checksum read one byte first, so a dropped folder is refused and the open file stays.
- Hash keeps the button, hidden and off, in its Base64, URL and JWT modes: a file dropped there is ignored and the browser does not open it. The other modes of the Encrypt page (encrypt, certificate, 2FA) have no file button and still leave a dropped file to the browser.
- A changed line ending does not count as changed text. Saying no to the question announces nothing.
- While another pane is full screen, a compact button takes no drops, since its message could not be seen.
- An empty file on the Open page is now refused; before, it opened the tool with its example.
- Help steps needed no change. The size message is one text with the number filled in; the limits are the same.
- Checked in headless Chrome with real drops (DevTools) on and beside the text box, Tab plus Space or Enter to the file dialog, and widths 1280, 768, 390 and 320 in English (light) and German (dark). Safari, Firefox and very large JSON are still not verified.
- Issue #272 (decision 7): the Colors, signature and settings file buttons already worked by keyboard. A rule in `styles.scss` (`label input[type='file'][hidden]`) keeps such inputs in the tab order and shows the focus ring on the label. Checked in headless Chrome: Tab reaches each one, and Enter and Space open the file dialog. They still take no drops. The Help step of the Data format converter no longer offers a file, because that page has no file button.
