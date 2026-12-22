# Morph browser extension

A thin Manifest V3 extension for Chromium browsers (Chrome, Edge, Brave). Right-click an image or selected text, or type `m` in the address bar, and the right Morph tool opens (in the side panel by default) with the content already in place. The extension has no tool code: Morph (the website) stays the one place where tools live.

Design, mockups and decisions: `docs/design/2026-12-21-browser-extension.md` and `docs/design/extension/`. The contract with Morph's `/open` page: `docs/design/extension/protocol.md` (v1). Implemented in #188.

## Build, load, test

Node 22.18 or newer (the build imports the TypeScript manifest builder directly); CI uses Node 24.

```
cd extension
npm ci
npm run build          # development build into dist/ (load this one)
npm run build:store    # Chrome Web Store build into dist/
npm run watch          # development build, rebuilt on change
npm test               # vitest
npm run check          # format, lint, typecheck, tests and a build (what CI runs)
```

Load unpacked: `chrome://extensions`, Developer mode, "Load unpacked", pick `extension/dist`.

The development build opens `https://morph.alexfix.dev` by default. To open a local Morph (for example `ng serve`):

```
MORPH_ORIGIN=http://localhost:4200 npm run build
```

`MORPH_ORIGIN` is only honoured by the development build.

### Testing against a LAN dev site

The development build trusts `MORPH_ORIGIN` as well: it is added to `externally_connectable.matches` (Chrome ignores the port in the pattern, so the worker still compares `sender.origin` exactly) and accepted by the service worker. Chrome accepts https IP hosts here (checked on Chrome 159). Example for a dev site served with `ng serve --ssl`:

```
MORPH_ORIGIN=https://192.168.0.111:4200 npm run build
```

Load `dist/` as an unpacked extension, then open the dev site once in the same browser and accept its self-signed certificate (otherwise the side panel stays blank). The store build ignores `MORPH_ORIGIN` and contains no trace of it.

`npm run package` builds both flavours and zips them into `dist-zips/morph-extension-<version>-dev.zip` and `-store.zip`. CI runs it and uploads them as the artifacts `morph-extension-dev` (14 days) and `morph-extension-store` (30 days, for a Web Store upload).

### Development build and store build

|                                                       | development (`npm run build`)                                             | store (`npm run build:store`) |
| ----------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------- |
| `key` in the manifest                                 | yes, stable id                                                            | no, the store assigns the id  |
| `externally_connectable.matches`                      | `https://morph.alexfix.dev/*`, `http://127.0.0.1/*`, `http://localhost/*` | `https://morph.alexfix.dev/*` |
| Origins the worker answers                            | Morph, and `http://127.0.0.1[:port]`, `http://localhost[:port]`           | Morph only                    |
| Test hook `self.morphTest` in the worker, source maps | yes                                                                       | no (removed at build time)    |

The store build folds `__DEV__` away (esbuild `minifySyntax`), so the test hook and the local-origin pattern are not in `dist/background.js` at all; CI greps the store bundle for `morphTest`, `127.0` and `localhost`.

The match patterns ignore the port, so the worker checks `sender.origin` again against the exact allowed origins on every message (`src/origins.ts`).

## The extension id and the `key`

Morph's `/open` page must call `chrome.runtime.sendMessage(<extension id>, ...)`, so the id has to be known. A manifest `key` fixes it:

- The development build carries the **public** key (`DEV_KEY` in `src/manifest.ts`), so every unpacked copy has the id `ndmgkmeiackklakhpkofebmjhapeffej`. A test checks that the key hashes to that id. Put this id in Morph's accepted-ids list (`web/src/app/core/extension/extension-ids.ts`).
- The matching private key was generated once with `openssl genrsa -out keys/dev-key.pem 2048` into the gitignored `extension/keys/` folder. It is not needed to build or load the extension and must never be committed (`.gitignore` covers `keys/` and `*.pem`; a test checks the manifest holds a public key only). To get a new id: generate a new pair, `openssl rsa -in keys/dev-key.pem -pubout -outform DER | base64 -w0`, paste it into `DEV_KEY`, and update Morph's id list.
- The **store build leaves `key` out** (like `build:store` in drift): the Chrome Web Store holds its own key and gives the item its own id, as does Edge Add-ons. The Chrome Web Store id is `mhjaaekinpgomcahnpajockmnbookajk`; it is `CHROME_STORE_ID` in Morph's list, and the only id a production Morph accepts. The store item's **public** key (from the dashboard's Package tab) is kept only as a string in `web/src/app/core/extension/extension-ids.spec.ts`, which derives the id from it; it is not in the manifest and nothing goes into `keys/`. Add an Edge Add-ons id to the list once that listing exists.

## Permissions

| Permission                              | Why                                                                                                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `contextMenus`                          | The "Morph" entries for images and selected text.                                                                                                                                                                              |
| `sidePanel`                             | Shows Morph beside the page.                                                                                                                                                                                                   |
| `activeTab`                             | Access to the one tab where the user clicked a Morph entry, for that click only. Needed to read an image that only the page can read.                                                                                          |
| `scripting`                             | Runs one function in that clicked tab to read the clicked image (`blob:` images, same-site images behind a login). Only after a click, only for images; never text, never on its own.                                          |
| `commands` (manifest key)               | Four keyboard shortcuts: Alt+M opens Morph on the selection, Alt+Shift+M the home page, Alt+Shift+R / Alt+Shift+V screenshots. No permission, no warning.                                                                      |
| `omnibox` (manifest key)                | The `m` keyword. No permission, no warning.                                                                                                                                                                                    |
| `externally_connectable` (manifest key) | Lets Morph, and only Morph, ask for its one-time payload.                                                                                                                                                                      |
| `optional_host_permissions`             | `https://*/*` and `http://*/*`, asked only when the user presses "Allow reading images from other sites" on the settings page. Used to fetch the one image the user right-clicked. Off by default, removable on the same page. |

No host permissions at install, **no `storage`**. Settings, the recent-tools list and the one-time payloads are in the extension's own IndexedDB (no permission needed, works in the worker and in the extension pages, nothing is synced to an account). `src/permissions.ts` is the single list; `test/manifest.test.ts` fails if it changes.

Chrome showed no install warning for this set in the prototype (`getPermissionWarningsByManifest` returned an empty list); confirm on the real store build.

## How it works

- **Put the result back** (`src/putback-page.ts`, `src/putback-store.ts`, `onPutback` in `src/handlers.ts`; design in `docs/design/2026-12-22-extension-putback.md`): when the menu click is on an editable element (`info.editable`), `markTarget` is injected into that frame (`activeTab` plus `scripting`, no new permission). It looks only at the focused text input, textarea or contentEditable host with a selection, keeps a weak reference to it, the range and the selected text in the extension's isolated world in the page under a new 128-bit id, and returns true or false. The worker stores `{ tabId, windowId, frameId, until }` under that id in IndexedDB (30 minutes, at most 20, no content) and the id goes to Morph in the take answer. Morph's `morph.putback` is answered only for an allowed Morph origin, takes the id once, checks where the page tab is now (`tabs.get`, `windows.get`) and that it is the front tab of a focused window (or the sender is the front tab of that same window, in which case the page tab is brought forward after the write; `inactive` keeps the id, as do `too_large` and `unsupported` from message validation), then runs `applyPutback`, which checks that the selected text is unchanged and replaces it with `execCommand('insertText')` (fallback `setRangeText` or a range insert plus an `input` event). `gone`, `changed`, `inactive`, `too_large` and `unsupported` write nothing. The injected functions register no event listeners (a test checks the file for `addEventListener`). Tests: `test/putback-page.test.ts` (jsdom, a dev dependency), `test/putback-store.test.ts`, `test/putback-handlers.test.ts`.
- **Screenshots** (`src/capture.ts`, `src/picker.ts`, `src/background/capture-canvas.ts`; design in `docs/design/2026-12-22-extension-capture.md`): "Capture a region…" and "Capture visible area" on the page's right-click menu, in the popup and as shortcuts. `activeTab` (granted by that click, shortcut or popup) lets the worker call `tabs.captureVisibleTab`; for a region it first injects the picker with `scripting` (an overlay: drag, Escape cancels, a stray click is ignored, it removes itself after 2 minutes), which sends back six numbers; the worker takes the picture, crops it with `OffscreenCanvas` and hands it over as an ordinary image payload named `screenshot.png`. The picture is taken before Morph opens (an opening side panel changes the layout). Over 25 MB it is encoded again as JPEG. A page the browser blocks (chrome://, the Web Store, other extensions' pages) gives the `blocked` answer and Morph's drop zone. The popup's capture buttons exist only when the toolbar mode is "popup" (settings page); in the default mode the toolbar button opens the side panel, and screenshots are taken from the right-click menu or the shortcuts. The picker is recorded per tab (in the extension's database, with an expiry, because the worker may sleep during the drag) and its message is accepted once, only from that tab and only while it is the active tab; the picker ignores synthetic (untrusted) events. The picture is taken once as a PNG and any JPEG retry is encoded from that same image. The settings page's "Change shortcuts" button opens `chrome://extensions/shortcuts`, which is the Chrome address; Edge and Brave use their own scheme (`edge://extensions/shortcuts`, `brave://extensions/shortcuts`) and may not open it, so set the shortcuts there by hand. The target tool is the "Send the picture to" setting (`captureTool`: none, `ocr`, `bgremove`, `photo`).
- **Suggestions** (#197): no extension code. Morph guesses what the arriving text is, on the device, and offers that tool first in its picker (`docs/design/2026-12-22-extension-suggest.md`); the extension sends nothing new and the protocol is unchanged.

- **Menu click** (`src/handlers.ts`): builds a payload (text up to 5 MB; image up to 25 MB, six types, checked by the first bytes), stores it under a random 128-bit base64url id with a 2 minute life, and opens `<morph>/open#x=<id>&tool=<tool>`. The panel or tab is opened first and the payload is read in parallel, because the click's gesture is short; a take that arrives early waits for the payload.
- **Reading an image**, in this order (`src/image-read.ts`): a `data:` address (bytes in hand); a service-worker `fetch` without cookies (the body is read in chunks with a running 25 MB cap, and the request is aborted on overflow or after 20 s); again with cookies if the user granted the optional permission; reading it inside the clicked page (`activeTab` + `scripting`); else an `unreadable` marker, and Morph shows its drop zone.
- **Morph takes the payload** with `chrome.runtime.sendMessage(id, { v: 1, type: 'morph.take', id })`. The worker checks `sender.origin`, the version and the message shape, answers once and deletes it. An unknown, used or expired id answers `gone`. A sender that is not Morph gets no answer at all.
- **Open in**: side panel (`sidePanel.setOptions({ tabId, path: <absolute address> })`, then `sidePanel.open({ tabId })`, falling back to a tab if the browser refuses), new tab, or "installed app" (best effort: a tab).
- **Open on the selection** (`openOnSelection` in `src/handlers.ts`, `src/selection-page.ts`, `openMorphLater` in `src/open.ts`; design in `docs/design/2026-12-22-extension-shortcut.md`): the command `open-selection` (default Alt+M) queues one injected function that returns the selected text or the address of a selected image, calls `sidePanel.open` in the same turn without waiting, then points the panel at a one-time payload carrying the tool last used for that kind (`lastTools` in IndexedDB: tool names only, kinds text/image/none, cleared by "Reset to defaults"); no selection opens that kind's last tool without content, or the home page. A refused panel falls back to a tab. `open-home` (Alt+Shift+M) is the toolbar button's action. The settings page lists the four shortcuts with their current keys (`chrome.commands.getAll`), "Not set" when a key is taken. Chrome allows four suggested keys per extension, so all four are used.
- **Pinned and recent tools** (`morph.tools` in `src/protocol.ts`, `onTools` in `src/handlers.ts`, `buildMenu` in `src/menus.ts`, `synced` in IndexedDB; design in `docs/design/2026-12-22-extension-sync.md`): Morph sends tool ids (never content) from an allowed origin; the worker drops unknown, repeated and non-id entries, caps the lists, stores them, and rebuilds the menu through the one `applyAll` queue when they changed. The menu shows up to five "Open in <tool>" entries first (`tool:<id>:<text|image|page>`). Settings page: a checkbox to turn it off (also forgets the list; Morph sends the lists again at every load, so Forget and Reset alone are undone then; while the box is off Morph still sends them and the extension ignores them; turning it back on refreshes at Morph's next load or change) and "Forget the tools Morph sent"; "Reset to defaults" clears it too. A message cannot write after the setting is off: the stored setting is re-read before each write and the worker clears the list when the settings page reports "off". Morph side: `web/src/app/core/extension/extension-sync.ts`.
- **QR code of this page or link** (`src/qr.ts`, the `qr` entries in `src/menus.ts`, `onMenuClick` in `src/handlers.ts`; design in `docs/design/2026-12-22-extension-qr.md`): the page entry (context `page`, `info.pageUrl`) and the link entry (context `link`, `info.linkUrl`) send the address (as the URL parser writes it; nothing stripped) as text with `tool=qr` and `via: 'page' | 'link'`; a click inside a frame sends the top page's address (`pageUrl`) through the usual one-time handoff. The link entry has its own parent item (`morph-link`, `LINK_PARENT_ID`, only while the entry is switched on) so a `mailto:` or `tel:` link, or a link when "On a link" is off, gets no empty "Morph" item. The items carry `documentUrlPatterns` / `targetUrlPatterns` of `http://*/*` and `https://*/*`, so they are not offered on chrome://, file://, about: and the like; the handler checks again (`isQrAddress`: http or https, at most 8,192 characters, refused and never cut) and answers `unsupported` otherwise. No new permission. Both can be switched off on the settings page ("On the page", "On a link").
- **Is the extension there** (`morph.ping`): Morph sends this content-free message once per page load (never on a page loaded with shared text in its address) and relies on the answer to detect the extension (any valid answer counts, today `unsupported`), so an unknown message type from an allowed origin must always be answered; see "morph.ping" in [protocol.md](../docs/design/extension/protocol.md).
- **Omnibox** `m`: suggestions from `src/tools.json` (name, id, aliases; at most five). `m jwt <text>` opens the tool with the text like a selection. Enter opens in the chosen place; Shift or Alt+Enter opens a tab.
- **Popup** (optional, set on the settings page): search, recent tools (ids only), "Open side panel", "Open in a tab". **Settings page**: open-in, menu entries, toolbar behaviour, the optional image permission, theme.

`src/tools.json` mirrors `web/src/app/core/tools/tool-registry.ts` (ids, names) and `app.routes.ts` (routes). `test/tools.test.ts` reads those files as text and fails if a tool is missing, renamed or unrouted, so the lists cannot drift. When a tool is added to Morph, add it to `tools.json` (and aliases if useful).

Languages: `src/_locales/<lang>/messages.json` for en, de, es, fr, it, pl, pt, tr, uk through `chrome.i18n`; the browser picks the language. `test/locales.test.ts` checks the same keys and placeholders in all of them. The translations are machine-assisted, with no native review yet. Tool names are English, as in Morph's registry.

## Privacy

- No network request of its own: no analytics, no telemetry, no call to Morph or any server. The only request it can make is the `fetch` of the one image the user right-clicked.
- No remote code; the default Manifest V3 content security policy.
- The content is held for at most two minutes in the extension's database until Morph takes it once. Expired items are deleted when the worker starts (every wake, `onStartup`, `onInstalled`), by a timer about 2 minutes after the hand-over while the worker is still awake, and when they are asked for (also when that transaction fails); a failed open deletes its payload at once. When a payload is taken or expires, the tab's side panel goes back to Morph's home, so no used one-time id stays as the panel's address. No `alarms` permission is used.
- The address Morph opens carries a one-time id and a tool name, never content. The page's host name (never its address) is passed so Morph can say "From the page you were on".
- Store listing and privacy text: `store/` (English).

## What is not covered by tests here

Pinned and recent tools (#196): unit tests only for the worker and the menu, and the Morph service with a stand-in `chrome.runtime`. The native menu with the synced entries and a real Morph page talking to the installed extension (see the report in #196 for what was run in headless Chrome); the store extension id is in Morph's accepted list since #199, but the store build talking to production Morph has not been run yet. Shortcut (#195): run in Chrome 159 through the dev hook (`morphTest.onCommand`) with a host permission standing in for `activeTab`: text, textarea part, image, no selection, remembered tools, storage holding no content, the settings list. Not run: the real key press, `activeTab` by a shortcut, `sidePanel.open` inside the shortcut's gesture (headless refuses it, so only the tab fallback ran), Alt+M conflicts per OS and layout. Put-back: the real right-click on an editable field (`info.editable`), `activeTab` instead of the test host permission, the side-panel path, fields inside iframes and shadow roots, Edge and Brave. It was run in Chrome 159 with a host permission standing in for `activeTab` (textarea, input, contentEditable, changed text, removed field, another tab in front); see the report in #194. The real right-click on a page (whether Chrome shows `page` entries on a selection or an image too), the `activeTab` grant by a shortcut and by the popup, `sidePanel.open` after the picker's drag, and the shortcut keys (Alt+Shift+R and V may be taken on a given machine). The picker, `captureVisibleTab`, the crop and the blocked pages were run in Chrome 159 with a host permission standing in for `activeTab`; see the report in #193. A native context-menu click, `sidePanel.open` inside the click's gesture window (and from the omnibox Enter), the omnibox UI, Edge and Brave, the store review of an absolute `sidePanel` path, and the optional-permission prompt. See the report in #188.
