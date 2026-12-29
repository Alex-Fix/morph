# Extension: screenshot and region capture (design note)

Date: 2026-12-22 · Issue #193 · Builds on `2026-12-21-browser-extension.md` and `extension/protocol.md`. A short note instead of mockups: the new UI is one small overlay, one popup section and one settings section, all in the existing look.

**Later change:** #314 to #316 added both captures as search actions in the extension's address bar and popup, and a picker hint for when the keyboard is not on the page (`2026-12-29-extension-search.md`).

## What it is

Take a picture of the current tab (the visible area, or a rectangle the person drags) and open it in an image tool (OCR, Background remover, Image toolkit with compress and convert) through the one-time handoff that already exists. A screenshot is just an image payload, so Morph needs almost nothing new.

## Ways in

- **Right-click menu, on the page** (not on an image or a selection): "Morph" has "Capture a region…" and "Capture visible area". They can be switched off on the settings page like the other entries.
- **Toolbar popup** (the optional popup): a "Capture this page" section with "Select a region" and "Visible area" and a "Send the picture to" choice.
- **Keyboard shortcuts** (manifest `commands`, changeable in the browser's shortcut settings): Alt+Shift+S region, Alt+Shift+V visible area. Chrome may leave a suggested key unassigned if another extension holds it. The region first had Alt+Shift+R, which is Chrome's own "Open in reading mode" (Chrome 159, Linux), so it was never assigned; the owner chose Alt+Shift+S (#282).
- **Settings page**: "Screenshots" with the same "Send the picture to" choice and a button that opens the browser's shortcut page.

"Send the picture to": Ask me in Morph (default, Morph's picker lists the image tools), Extract text (OCR), Remove background, Compress or convert (the Image toolkit). The choice is one tool name in the extension's settings; no content.

## How it works

1. The click, the shortcut or the popup button gives `activeTab` for that tab. No new permission: `activeTab` lets `tabs.captureVisibleTab` take the picture and `scripting` (already there) inject the picker, both only for that tab and only now.
2. **Visible area**: the worker calls `captureVisibleTab`. **Region**: the worker injects the picker (`src/picker.ts`) into the top frame. The picker dims the page, shows "Drag to select an area. Press Esc to cancel.", and lets the person drag. Escape, the same shortcut again, leaving the page or 2 minutes with no drag all remove it and send nothing. A drag under 8 px is a stray click and is ignored. When the person lets go the overlay is removed, two frames later it sends six numbers (the rectangle in CSS pixels and the viewport size) and the worker takes the picture and crops it. The picker reads nothing from the page and sends no content.
3. **The picture is taken before Morph opens.** A side panel that opened first would narrow the page and change the layout under the rectangle. Morph opens inside the callback that delivers the picture, the last moment at which the browser still allows the panel (#282, "Side panel, checked with real input" in `2026-12-21-browser-extension.md`).
4. The crop scales by bitmap size over viewport size, so display scaling and browser zoom need no special case. It is done in the service worker with `createImageBitmap` and `OffscreenCanvas` (no offscreen document, no permission).
5. The PNG goes into the one-time store like any image and Morph takes it once. Over 25 MB the capture is encoded again as JPEG once; if that is still over, Morph shows "too large".
6. If the browser refuses (chrome:// pages, the Web Store, other extensions' pages, the built-in PDF viewer, a tab that has lost `activeTab`; with a real shortcut or menu click Chrome 159 did capture the visible area of a chrome:// page, but not a region), the worker stores a `blocked` marker. Morph opens with "Morph could not capture this page" and the image drop zone, so the person can still drop a file. This is a new failure reason in the protocol (`blocked`); an older Morph shows its message for `unsupported`.

## Privacy

- No content in URLs (the address carries the one-time id and a tool name), no content in settings, `localStorage` or stats. The file name is `screenshot.png`, never the page title or address. Only the host name of the page is passed, to say "From the page you were on".
- The picture lives in the extension's own database for at most 2 minutes, until Morph takes it once, like every other payload.
- The picker's message is accepted only from this extension's own script in a tab's top frame, with a strict shape (finite numbers, a rectangle inside the viewport).
- Nothing is uploaded and the extension makes no request of its own.

## Decisions for the owner

- **No new permission.** `activeTab` and `scripting` already cover it. `commands` is a manifest key without an install warning. If the owner prefers not to ship default shortcut keys, delete `suggested_key` in `src/manifest.ts`: the shortcuts then stay unassigned until set by the person.
- Default "Send the picture to" is "Ask me in Morph". OCR as the default is a one-line change (`DEFAULT_SETTINGS.captureTool`).
- Not built: capturing a full scrolling page (needs several captures stitched together and scrolling the page), a keyboard-only way to pick a region (the visible-area capture is the keyboard route), and capture of other windows or the desktop.
