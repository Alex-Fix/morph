# Extension: paste an image or text into the popup

Date: 2026-12-29 · Issue #318 · Status: approved by the owner 2026-12-29

## What it is
Paste an image or text into the popup, see matching tools, open one with the content already in it.

## UI

| Pasted | Popup shows |
|---|---|
| Recognised text (JSON, JWT, Base64, colour...) | "Pasted text · JSON · Characters: 41", best tool first; the text is not shown |
| One web link | QR code; encode and decode |
| Long or multi-line text | All text tools |
| Short plain text, or "10 km" | Goes into the search box as usual |
| Image | Type and size, then Resize, Copy the text, Convert, Image to Base64, Remove background (fewer for GIF, BMP, AVIF) |
| Other file, image over 25 MB, text over 2,000,000 characters | A message; nothing is held |

A Remove button, typing or closing the popup forgets the content. Mockup needed for the held state.

## How it works
- **Reading:** the `paste` event gives the content without a permission. A "Paste" button would need `clipboardRead`, so there is none.
- **Shared rules:** `pasted-text.ts` and `tool-map.ts` hold the logic but reach Angular through `handoff.ts` and `file-handoff.ts`. Imported today they add 1.4 MB. Move `matchTools` with its rules, and `MAX_HANDOFF`, into files without Angular. Behaviour does not change. Upper bound after that: 22 KB, `popup.js` only.
- **Hand-over:** the popup checks the bytes with the existing `buildImagePayload` or `buildTextPayload`, writes to the existing one-time store, then opens Morph. Content cannot go through the worker's messages, which are JSON only.
- **Protocol:** images use names that already exist. Text needs five new ones: `urldecode`, `timestamp`, `cron`, `color`, `regex`. An older Morph shows its picker, which puts the right tool first. `via: 'entered'` from #319 is also allowed on images.
- No page host is sent, and "last tool" is not changed.

## Options

| Option | For | Against |
|---|---|---|
| **A. Tools listed in the popup (recommended)** | What the ticket asks for; same rules as Ctrl+K | Web files to split; one more popup state |
| B. Paste, then open Morph's picker | Very small; no web change | One more step; not "pick in the popup" |
| C. Own rules in the extension | No web change | Two sets of rules that drift apart |

## Privacy and safety
- No permission change. Nothing is read before the person pastes.
- Held in the popup's memory. Only a chosen tool writes it to the one-time store.
- **New path:** the popup writes content to that store; until now only the worker did. If Morph never takes it, it is deleted when the worker next wakes, as today. `security-reviewer` must check this.
- Pasted text can be a secret, so only its kind and length are shown.

## Tests
- Every row of the table; text and image together.
- Every tool and mode has a name that Morph accepts.
- Test word: not in the address, stats or settings.
- Web specs pass unchanged after the split; a test keeps Angular out of the popup bundle.
- Browser: real Ctrl+V of a screenshot and of text, a 25 MB image, panel and tab, keyboard only, German and Ukrainian, 600 px height.

## Docs
Both READMEs, `protocol.md`, store listing (9), store privacy and dashboard texts, website privacy page (9).

## Decisions for the owner
1. Keep the popup off by default? (Owner: yes. The button keeps opening Morph, which already takes pasted content through Ctrl+K. The welcome page can mention the popup in one line.)
2. Offer the five image tools, not the ten actions of Ctrl+K? (Owner: yes. Crop, rotate, PDF and the others need a new protocol field; that can be a later ticket.)

## Not built
Paste button, drag and drop, PDFs and other files, several images.

## Not verified
- That the side panel still opens after a 25 MB write. Probe this first; the fallback is a tab.
- Pasting copied image files on Windows and macOS.
