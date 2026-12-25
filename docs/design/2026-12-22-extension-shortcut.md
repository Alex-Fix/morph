# Extension: keyboard shortcut to open Morph on the selection (design note)

Date: 2026-12-22 · Issue #195 · Builds on `2026-12-21-browser-extension.md`, `extension/protocol.md`, `2026-12-22-extension-capture.md` and `2026-12-22-extension-putback.md`. A short note instead of mockups: the only new UI is a "Keyboard shortcuts" section on the settings page, in the existing card style (a heading, a help line, a list of rows, the existing "Change shortcuts" button).

## What it is

Two new manifest `commands`, changeable at `chrome://extensions/shortcuts` (the settings page lists the current keys and has the button):

- **Open Morph on the selected text or image**, default **Alt+M**. Opens Morph (side panel, or a tab by the "Open Morph in" setting) with what is selected, in the tool most recently used for that kind of content, or Morph's picker when there is none yet.
  - Selected text: the text, in the last tool used for text.
  - A selected image (a range that contains an image and no text): the image, in the last tool used for images.
  - No selection (or a page the browser blocks): that tool's page without content (the last tool used without content), or the home page.
- **Open Morph's home page**, default **Alt+Shift+M**. Same as the toolbar button in its default mode.

Chrome allows four suggested keys per extension; these are the third and fourth (with Alt+Shift+S and V for screenshots). Alt+M may already be taken by the browser, another extension or the keyboard layout (on some it types a character); then Chrome leaves it unassigned and the settings page shows "Not set". The settings page says so and links to the browser's shortcut page. Alt+Shift+R was also reported "Not set" in the headless Chrome used for testing.

## "Most recently used tool per kind"

Stored in the extension's IndexedDB (`kv` key `lastTools`): `{ text?: tool, image?: tool, none?: tool }`, **tool names only**, validated on read against the known tools (`routeOf`). Never text, image bytes, file names, addresses or hosts. Recorded by the entries the extension itself opens: a right-click entry on text (kind text) or an image (kind image), the omnibox and popup with text (text) or without (none). It does not know which tool the person switched to inside Morph ("Choose another tool"); that is on the Morph side of the line and would need a new message, so it is not built. "Reset to defaults" on the settings page clears it. It is never sent anywhere and never in stats.

## How it works (the gesture rule)

`sidePanel.open` needs the user gesture and must not wait for anything slow. The tool depends on the selection, which needs an injected function. So, inside the command handler:

1. `scripting.executeScript` for `readSelection` (`src/selection-page.ts`) is **queued first** (before the panel opens, which could move focus). `activeTab` is granted by the shortcut, so no host permission; frames the browser refuses are skipped. It runs in all frames and the focused frame with a selection wins.
2. `sidePanel.open({ tabId })` is called in the same turn, **without waiting** for the selection.
3. When the selection is known the worker stores a normal one-time payload (text or image, through the existing readers) with `tool` set to the remembered tool, and calls `sidePanel.setOptions({ tabId, path: <open#x=id> })`; the open panel follows. If `open` is refused (no gesture, no panel support, or "Open in" is Tab or app), a tab is created with the same address (creating a tab needs no gesture). The one-time store, the 2-minute lifetime, the panel reset (when it closes) and the origin checks are the existing ones; the address carries only the id (the protocol already lets the response's `tool` win over the address, so there is **no Morph change and no protocol change**).

The panel therefore shows Morph's home for a moment before the selection arrives. A worker that just woke takes "Open in" from the copy the browser keeps (#282; waiting for IndexedDB there made Chrome refuse the panel). With nothing selected and no remembered tool, a panel that is already open on handed-over content is left as it is.

`readSelection` reads the page's selection only (text, or the first image inside it), never a password field, registers no event listener and changes nothing; its source is tested for that. Text over 5 MB gives the existing "too large" state.

## Privacy and safety

- No new permission and no host permission (`activeTab`, `scripting`, `sidePanel` and `commands` are already declared or need no warning). The injection happens only when the person presses the shortcut, in that tab.
- No content in addresses, storage (apart from the one-time payload that Morph takes once), stats or the remembered tool names.
- The selection that is read is the selection the person made and asked Morph to open. Nothing else on the page is read.

## Decisions for the owner

- Default keys Alt+M and Alt+Shift+M (delete `suggested_key` in `src/manifest.ts` to ship them unassigned).
- The remembered tool follows only entries opened by the extension, not switches made inside Morph.
- Put-back is not offered for a text opened by the shortcut (it would need the focused field marked after the panel opened); the right-click entries keep it.
- Tested with real key presses in #282. Before that not tested: the real key press and a real gesture (headless Chrome cannot send accelerator keys; a DevTools "user gesture" evaluation was refused by `sidePanel.open`, for the existing menu path too).
