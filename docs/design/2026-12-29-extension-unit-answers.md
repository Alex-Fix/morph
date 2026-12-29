# Extension: instant unit answers

Date: 2026-12-29 · Issue #319 · Status: approved by the owner 2026-12-29

## What it is
"m 10 km to miles" shows "10 km = 6.213711922 mi" in the address bar. The popup shows the same as its first row.

## UI
- Row: the answer, then "Unit converter". Enter opens the converter filled in, as on the website.
- Same rules as the website: nine languages, "10 km" alone uses the usual unit, below absolute zero shows the message.
- Today such text goes to Morph's picker on Enter.

## How the website does it
- `core/units/conversion.ts` and `units.ts` are plain TypeScript without Angular, so the extension can import them as they are.
- `unit-answers.ts` is the Angular part and is not needed.
- The website loads this code with the first digit. A service worker cannot use `import()`, so in the extension it is always in the bundle.

## How it works
- **Code:** import the two files. Build the word list at the first digit (under 1 ms on this VM).
- **Words:** `search-words.mjs` adds a second message, `unitWords`, per language. It also holds the language code, so "1.000 km" is read by the language shown. All needed texts exist in all eight dictionaries. Measured: 2.0 KB (Turkish) to 5.7 KB (Ukrainian).
- **Enter:** the answer comes before the search rules. The only tool alias that starts with a digit is "2fa", and it gives no answer.
- **Opening the converter:** the amount goes through the one-time hand-over as fixed text ("length 10 km mi"), never in the address. The converter already reads this form.
- **Protocol:** one new tool name, `units`, in `tool-map.ts` and `protocol.md`. An older Morph does not know it and shows its picker, so no version bump is needed.
- **Banner:** Morph would say "From the page you were on", which is wrong here. It is already wrong today for text typed in the address bar. Add the optional `via: 'entered'` with the text "From the extension. Nothing was uploaded". An older Morph ignores unknown `via` values.
- Not recorded as "last tool for text", so Alt+M does not change.

## Options

| Option | For | Against |
|---|---|---|
| **A. Import the website's files (recommended)** | Same answers, no drift, small | +17 KB in two bundles; a website change can break the extension's CI |
| B. Move them to a shared package | Clear ownership | New folder and build setup for two files; #320 already imports directly |
| C. Ask Morph for the answer | No unit code | Needs Morph open; too slow while typing |

This answers the ticket's open question: importing is enough. It is the same approach the owner approved for the search.

## Privacy
Calculated inside the extension, no request. On Enter the amount and unit names are held like other handed-over text, until Morph takes them (normally two minutes at most).

## Tests
- The website's conversion cases in nine languages give the same answer in the extension.
- Existing Enter tests and phrases stay unchanged.
- "2fa", "3d", "4k" and "7z" give no answer.
- The build fails when a word is missing.
- `units` with an old and a new Morph.
- Real typing in Chrome, panel and tab, with a worker that was asleep.

## Docs
Both READMEs, `protocol.md`, store listing (9), store privacy text, the "Not built" line in the search note.

## Decision for the owner
1. Enter opens the filled-in converter, as on the website? (Owner: yes. Copying from the address bar would probably need a clipboard permission.)

## Not built
Copy button, currency, maths.

## Implementation notes

- Code: `extension/src/units.ts`, `finder.ts`, `search-words.mjs`; the popup's hand-over is `src/popup/hand-over.ts`. The two website files needed type-only fixes for the extension's stricter compiler settings.
- Size: +18.5 KB in `background.js`, +22 KB in `popup.js` (the units, and the one-time store that the popup now writes to).
- With an answer the only other row is "Unit converter". It also makes the address bar show the answer: without a row to suggest, Chrome does not draw its first row again.
- Text over 100 characters or with line breaks gives no answer, like the search.
- For typed or pasted text the banner's second line says "Characters: n" instead of "Selection"; for an amount it is empty, because the fixed words are not what was typed.
- Run with real typing in Chrome 159 (Linux), English and German, with an awake and a sleeping worker: the side panel opens on the filled-in converter.

## Not verified
How narrow windows cut the row; Edge and Brave.
