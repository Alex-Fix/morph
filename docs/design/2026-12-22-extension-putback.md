# Extension: put the result back into the page field (design note)

Date: 2026-12-22 · Issue #194 · Builds on `2026-12-21-browser-extension.md`, `extension/protocol.md` and `2026-12-22-extension-capture.md`. A short note instead of mockups: the new UI is one button and one message line inside the existing banner.

## What it is

Select text in a text box on a page (an input, a textarea or a rich editor), right-click, choose a Morph entry (Format JSON, Decode Base64, URL, Hash, ...). Morph opens with the text. The banner then shows **Put result back**: one click writes the tool's current result over the text that was selected, in that same field. Nothing is copied through the clipboard and nothing is uploaded.

## UI

- **Banner** (above the tool, in the side panel or a tab): next to "Choose another tool" a primary button "Put result back" and a line of help: "Replaces the text you selected in the page with the result." It appears only when the text came from an editable field **and** the open tool has a result to offer.
- **Result line** under the buttons. Success: "Put back into the page." (also read out by the banner's live region). Failure (`role="alert"`, nothing was written):
  - field gone: "The field is no longer on the page, so nothing was changed. Copy the result instead."
  - text changed: "The text in the field changed since you selected it, so nothing was replaced."
  - wrong tab: "Go back to the tab you selected the text in, then try again." (the button stays)
  - too large: "The result is too large to put back." (5 MB, the same as the text limit)
  - anything else, or an extension that does not answer: "Putting the result back did not work. Nothing was changed."
- After a success or a final failure the one-time id is used up and the button disappears; focus moves to the result line so keyboard and screen reader users are not dropped on the page.
- Tools that offer a result (they say so with `ResultOffer.offer(tool, () => text)`): JSON formatter (the formatted or minified output), Encode & decode (the converted text), Hash, Base64 & JWT (Base64 and URL: the converted text; Hash: the SHA-256 hex; the JWT view is a report and offers nothing), Text tools in Case mode. Other tools, and Compare, show no button. A tool that is not listed here can opt in with one line.

## How it works

1. **At the click.** The Morph menu entry gives `activeTab` for that tab. The menu event says whether the click was on an editable element (`info.editable`). If it was, the worker runs one injected function (`src/putback-page.ts`, `markTarget`) in the clicked frame. It looks **only at the focused element** (and refuses it unless its selected text equals the `selectionText` the browser reported, line ends and no-break spaces aside; the injection is queued before Morph opens, so a panel opening cannot move the focus first): a text input (types text, search, url, tel; not password, number or email, which have no selection API), a textarea, or a contentEditable host, not read-only or disabled, with a non-empty selection. It remembers that element (a weak reference), the selected range or offsets and the selected text, in the extension's own JavaScript world inside that page, under a new random 128-bit **put-back id**. The page's own scripts cannot see it. The function returns only true or false.
2. **In the worker.** A record `{ tabId, windowId, frameId, until }` goes into the extension's IndexedDB under the put-back id (no content, no address, 30 minutes, at most 20 at once). Not in worker memory: the worker may sleep between the click and the put-back.
3. **To Morph.** The put-back id travels with the text in the existing one-time answer to `morph.take` (`putback: { id }`). Morph keeps it in memory with the held content and with the id of the extension that answered. It is never written to an address, local storage or IndexedDB, and never to stats.
4. **At the put-back click.** Morph sends `{ v: 1, type: 'morph.putback', id, text }` to that extension. The worker:
   - answers nothing at all unless `sender.origin` is an allowed Morph origin (the same check as `morph.take`);
   - validates the message (version, type, id shape, non-empty text, 5 MB);
   - takes the record **once** (the take deletes it; an unknown, used or expired id is `gone`);
   - checks the **tab**: the worker asks the browser where the page tab is *now* (`tabs.get`, then `windows.get`; the tab may have been dragged to another window). The page tab must be the active tab of a focused window (side panel), or the sender must be the front tab of that same focused window (Morph opened as a tab; the page tab is brought forward again after a write). Otherwise `inactive`, and the record is put back so the person can switch tabs and retry. A closed page tab is `gone`. Limit: the window `focused` flag is what the browser reports; if it is wrong on some platform the result is a harmless `inactive`, never a write to the wrong tab;
   - runs the second injected function (`applyPutback`) in that tab and frame. It finds the one remembered field, **checks that the selected text is still exactly what it was** (offsets for inputs, the live range for contentEditable) and replaces it with `document.execCommand('insertText')`, so the page's own undo and its framework see a real edit; if the browser refuses, it falls back to `setRangeText` or a range insert plus an `input` event. Nothing else on the page is read. It returns `ok`, `gone` or `changed`.
5. A refused injection (the tab was closed or navigated, the frame is gone) is `gone`.

## Privacy and safety

- **No content in addresses, storage or stats.** The result goes only in the one message from Morph to the extension on the same device, and then into the page's field. The stats event is `{ tool, converter: 'extension-putback', txt, size band }`.
- **No new permission, no host permission.** `activeTab` (granted by the click on the Morph entry, valid for that tab until it navigates) and `scripting` (already there for images and the screenshot picker) cover it. Nothing is injected into a page on its own.
- **Acts only on the person's clicks** (the menu entry, then the button in Morph). It never reads other fields and never writes anywhere but the remembered field.
- **One-time id and origin checks.** A 128-bit random id, used once, 30 minutes at most; the sender must be an allowed Morph origin (the manifest `externally_connectable` list and `isAllowedOrigin`, the same as the handoff); the extension that answered the take is the only one Morph sends the result to.
- **Untrusted events.** The injected functions register no event listeners at all, so a page that fires synthetic events cannot trigger a write (a test fails if `addEventListener` appears in that file). The picker, which has listeners, already ignores events that are not `isTrusted`.
- **Never the wrong place.** The remembered element is a weak reference in the page's isolated world; a removed field, a read-only field, a reloaded or navigated page, or a different selected text all end in `gone` or `changed` with nothing written. Passwords are never offered.
- **Residual trust.** Any script running in an allowed Morph origin that holds the id can write once into that field (the result text is whatever it sends). The id is only in Morph's memory and the extension answers no other origin. The bridge waits 8 seconds; a slow worker could still write after Morph has shown a failure, so "nothing was changed" is exact only for answers the extension sent.
- **Which answers keep the id.** `inactive` (nothing was touched), and message-validation failures (`too_large`, `unsupported`), which happen before the id is taken. Every other answer uses it up.
- **Honest limits.** A tool result is whatever the tool shows at the click; the person is trusted to look at it before clicking. A single-line input turns line breaks into spaces (the browser's own rule for that kind of field).

## Decisions for the owner

- **No new permission.** If the owner prefers not to inject on the menu click for editable fields, the feature can be dropped without touching anything else; the id is simply never issued.
- **Morph as a tab.** In a tab, the active tab is Morph itself, not the page, so the rule is "the page tab is in front, or the sender is the tab in front in the same window" and the page tab is activated after the write. Strictly requiring the page tab to be in front would make the tab mode need a second switch of tabs and click.
- **Hash puts back SHA-256 only**, not the other algorithms; the JWT view and Compare offer nothing.
- Not built: replacing the whole field when nothing was selected, putting a result back into a field in a closed shadow root, and a keyboard shortcut (see `2026-12-22-extension-shortcut.md`; put-back is not offered for it).
