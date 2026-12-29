# Browser extension (mockups)

Date: 2026-12-21 · Status: direction approved (issue #187); implementation is #188. The Morph side (the `/open#x=` handoff, banner, picker, error states) is built in `web/` (see README, "Browser extension handoff"); the extension itself is built in `extension/`.

Mockups: `docs/design/extension/index.html` (open it in a browser; every screen in light and dark, with a switch). `docs/design/extension/overview.png` is a montage of the main screens.

## Goals and non-goals

Goals

- A thin Manifest V3 launcher for Chromium browsers (Chrome, Edge, Brave): right-click an image or selected text and open it in the right Morph tool; Morph in the side panel; a toolbar button; an address-bar keyword (`m`).
- Nothing is uploaded and the extension collects nothing. The selection goes from the page to Morph on the same device and nowhere else.
- The smallest permission set the browser offers, with no host permissions and no remote code.
- Morph stays the single place where tools live. The extension has no tool code.
- Same look and the same nine languages as Morph.

Non-goals

- Bundling the app, the wasm runtimes or the ML models in the extension (size, store review on every tool change, duplicate update path).
- Firefox and Safari. Firefox has a different side-bar API and a working "menu is about to open" event; Safari needs a different packaging. Later, if wanted.
- Reading page content, page addresses or history; screenshots; "select an area of the page".
- Marketing material beyond the store text blocks the listing needs.
- Any Angular or extension code in this PR.

## What the mockups show

| Screen | File |
| --- | --- |
| Context menu on an image | `01-context-menu-image.html` |
| Context menu on selected text | `02-context-menu-text.html` |
| Side panel (home, tool, menu, offline) | `03-side-panel.html` |
| Landing state after a click (text, picker, image, "Open in Morph…") | `04-incoming-selection.html` |
| Omnibox keyword | `05-omnibox.html` |
| Toolbar popup (optional) | `06-toolbar-popup.html` |
| Settings page | `07-options.html` |
| First run, permission wording, store text | `08-first-run-and-store.html` (the welcome page is now `11-welcome.html`) |
| Error and empty states | `09-error-states.html` |

Decisions visible in the mockups:

- **One parent entry "Morph" in the right-click menu** with a submenu. Image: Remove background, Extract text (OCR), Compress or convert…, Open in Morph…. Text: Format JSON, Decode Base64, Decode JWT, URL encode or decode, Hash (SHA-256), Compare with…, Open in Morph…. Entries are fixed per kind (see the next point), can be switched off in the settings, and "Open in Morph…" is always present.
- **The text menu cannot show only the entries that fit the selection.** Chrome builds the context menu before extension code runs and has no "menu about to open" event (`contextMenus.onShown` exists in Firefox, not in Chrome; verify against the current Chrome docs). Per-selection menus would need a content script on every page, i.e. host permissions, which is excluded. Instead the check moves into Morph: after the click the tool opens with the text, shows its normal inline error if the text does not fit, and offers "Choose another tool", with tools that fit suggested first. Screen 02 shows the ideal menu for comparison, marked as rejected.
- **Menu titles never include the selection** (a selected token would be echoed in the menu).
- **The toolbar button opens the side panel in one click by default.** A popup is optional because a set popup disables `action.onClicked`; the popup then needs its own "Open side panel" button.
- **The side panel is the narrow (phone) layout of Morph that already exists** plus an "embedded mode" (below), under a 36 px bar owned by the extension holding "Open in a tab".
- **The landing state** is one banner component on every tool: "From the page you were on — nothing was uploaded", the kind and size of what arrived, a dismiss button and "Choose another tool" (a bottom sheet in the panel).
- **Morph owns almost all messages** (landing, too large, unreadable, expired), so they are translated by Morph's existing dictionaries. The extension owns only: menu titles, options, popup, the slim bar, the offline page and the welcome page.

## Architecture

```
page (any site)
  | right-click, or omnibox, or toolbar button
  v
service worker (background.js)            contextMenus, omnibox, action, sidePanel
  | stores payload in chrome.storage.session under a random id (memory only)
  | opens Morph at  https://morph.alexfix.dev/open#x=<id>   (or a tool path)
  v
Morph page (side panel or tab)
  | asks the extension for the payload by id, once  (see "Handoff")
  v
Morph tool with the text or image prefilled
```

Pieces:

- **Service worker.** Creates the menus on install and when settings change (`contextMenus.removeAll` then `create`; menu items must be created in `runtime.onInstalled`, not on every worker start). Handles `contextMenus.onClicked`, `omnibox.onInputChanged` / `onInputEntered`, `action.onClicked`. MV3 workers are short-lived, so nothing is held in worker variables: state is in `storage.session` (kept in memory by the browser, cleared when the browser closes, not synced).
- **Context menus API.** `contexts: ['selection']` and `['image']`. `info.selectionText` gives the text, `info.srcUrl` the image address. Chrome groups the extension's items under one entry (we create the parent explicitly).
- **Side panel API.** `chrome.sidePanel.open({ windowId })` (Chrome 116 and later) must be called in a user gesture; a context-menu click and a button click count. `setOptions({ path })` takes a path **inside the extension package**, not a web address. This one fact drives the embedding question below.
- **Omnibox.** Manifest `omnibox.keyword`. No permission and no install warning. Suggestions come from a tool list shipped in the extension.
- **Options, popup, welcome, offline pages.** Plain extension pages, plain HTML/CSS/TypeScript, no framework, Morph tokens copied as CSS variables.
- **Own tool list.** Name, id, aliases for search and the menu mapping. A copy, updated per release; generated at build time from `tool-registry.ts` if the implementation wants to avoid drift.

### Showing Morph in the side panel: two ways, both with open questions

Because `sidePanel` pages must be extension pages, there are two ways to get Morph into it.

**A. An extension page with an `<iframe src="https://morph.alexfix.dev/...">`.** Works with any extension, but:

1. **Morph currently refuses to be framed.** `web/scripts/csp-lib.mjs` sets `frame-ancestors 'none'` in the CSP and `X-Frame-Options: DENY`, and `web/docker/default.conf.template` includes that file in every location. For A to work the server must allow the extension as an ancestor: `frame-ancestors 'self' chrome-extension://<id>` (one entry per store id: the Chrome Web Store and the Edge Add-ons store assign different ids, and a development build has a third), and `X-Frame-Options: DENY` must be dropped or it will still block in browsers that apply both. Chrome documents that a CSP `frame-ancestors` takes precedence over `X-Frame-Options` when both are present; confirm before relying on it. Whether Chrome accepts a `chrome-extension://` source in `frame-ancestors` should be confirmed in the prototype.
2. The change loosens a deliberate security header for everyone (clickjacking protection). Mitigation: allow only the exact extension ids, keep `frame-src 'none'` (that one is about what Morph embeds, unrelated), and serve the relaxed header only where needed (all routes, because a service-worker-cached `index.html` carries the header it was first stored with; a per-request condition such as `Sec-Fetch-Dest: iframe` would be defeated by that cache; **unknown, test it**).
3. **Storage in the frame is partitioned.** Morph in an iframe under a `chrome-extension://` page is a third-party context, so its `localStorage`, IndexedDB, Cache Storage and service worker are keyed to the extension, not shared with the person's normal use of `morph.alexfix.dev` or the installed app. Consequences: favourites, language, theme and "recent" set in the panel are separate from the website; the 4.4 MB background model, OCR language data, Pyodide and other lazily cached assets are downloaded again for the panel; the "works offline" promise of the installed app does not carry over; and whether Angular's service worker registers in such a frame at all needs to be tested. This affects the offline behaviour (below).
4. Other frame details to test: `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Resource-Policy: same-origin` (both are about other cases, but a loaded-in-frame page must be tested); clipboard write needs `allow="clipboard-write"` on the frame; file pickers and drag-and-drop from the desktop into a framed page; `Permissions-Policy` for anything Morph asks for.

**B. Navigate the side panel page itself to Morph** (the panel page loads, then `location.replace('https://morph.alexfix.dev/...')`). If the browser allows an extension side-panel page to navigate away to a web address, Morph becomes the top-level page of the panel: no framing headers to change, first-party storage shared with the person's browser profile (favourites, models, offline cache all shared), and the service worker works. **I could not verify that the side panel allows this and keeps working; it is the first thing the prototype must test.** If it works it is clearly better than A. Unknowns: whether Chrome keeps the panel's `chrome-extension://` context after navigation (it should not, so extension APIs are gone, which is fine), whether Edge and Brave behave the same, and whether a later Chrome version closes the gap.

Recommendation: prototype B first. If B does not work, use A and make the header change deliberately, with the exact ids. Everything below is written so that the same handoff works in both.

## Handoff: how the selection or image reaches Morph

Constraints: no host permissions (so no content script on the Morph page and no `scripting.executeScript` into it), nothing in a place a server or a synced history sees, works in a side panel, a tab and an installed app, text up to Morph's 2,000,000-character limit, images up to the tool's limit (25 MB for the background remover), and one-shot.

| Option | How | Pros | Cons |
| --- | --- | --- | --- |
| 1. URL query (`/open?text=…`) | What the existing share target does | Zero extra code; Morph already reads `text`, `url`, `title` on `/open` and strips them | Sent to the server in the request line (access logs), may be kept in proxies, history and sync; size limits; no images. Rejected. |
| 2. URL fragment (`/open#t=<base64url>`) | Text in the fragment | Fragments are not sent to the server; no extra permission or API; works in any frame or tab | Still part of the address Chrome stores in **history** (and synced history) when opened as a tab, even if Morph removes it with `history.replaceState`; practical size limit (a few hundred KB, beyond that URL limits); no images without a huge data URL; a secret ends up in a bookmark or history entry. Acceptable only for the side panel, where there is no history entry (verify), and only for small text. |
| 3. `postMessage` from an extension page that frames Morph | The panel page (way A) posts `{id, payload}` to the iframe after a handshake; Morph checks `event.origin` against the allowed extension ids | Nothing in any URL; images as transferable `ArrayBuffer`; no extra permission | Only works with way A (a framed Morph); needs the `frame-ancestors` change; not usable for a new tab or the installed app. |
| 4. `externally_connectable` pull | Manifest `externally_connectable.matches: ["https://morph.alexfix.dev/*"]`. The page calls `chrome.runtime.sendMessage(EXTENSION_ID, {type:'take', id})` and the worker answers from `storage.session` and deletes the entry | Works for a **top-level** Morph (way B, a tab, the installed app window); nothing sensitive in the URL, only a random one-time id that is useless without the extension; works for text and images; **no host permission** (the `matches` are a different mechanism; see "unverified") | Morph needs the extension id(s) (one per store) and a small `chrome.runtime` shim; messages are JSON, so an image travels as base64 (about 33 percent larger, up to the 64 MiB message cap); in a framed Morph (way A) it may not be available (unverified). |
| 5. Content script on the Morph origin | `content_scripts.matches: ["https://morph.alexfix.dev/*"]` | Straightforward | Is a host permission: the install dialog says "Read and change your data on morph.alexfix.dev". Violates the no-host-permissions rule. Rejected. |
| 6. Clipboard | Extension writes the clipboard; Morph reads it | Simple idea | Overwrites what the person copied, needs `clipboardWrite` or an offscreen document, Morph's read triggers a permission prompt, and it is racy. Rejected. |
| 7. IndexedDB or storage shared with Morph | Extension writes where Morph reads | | Not possible across origins (storage is per origin). Rejected. |

**Recommendation: option 4 (pull by one-time id through `externally_connectable`) as the main channel, with option 3 as the equivalent if way A is chosen, and option 2 only for small text in the side panel as an optional simplification.** Reasons: the content never appears in an address (history, sync, logs), the one-time id is useless to anyone else and is deleted after one read or after 60 seconds, images work, and no permission beyond the list is needed.

Sketch of the contract (for #188; names are not final):

- Worker: `const id = crypto.randomUUID(); await chrome.storage.session.set({ ['x:' + id]: { kind: 'text'|'image', tool: 'json', mode, data, mime, name, at: Date.now() } });` then open `https://morph.alexfix.dev/open#x=<id>&tool=json` (the tool name is not sensitive).
- Morph (`core/handoff`, new `ExtensionInbox`): on load, if the fragment has `x=` and `chrome.runtime?.sendMessage` exists, call it with the allowed id list, receive `{ok, kind, data}` or `{ok:false, reason: 'expired'|'too-large'|'unreadable'}`, clear the fragment with `history.replaceState`, then feed the existing `Handoff` (text) or `FileHandoff` (a `File`) and navigate to the tool. Show the banner. The existing 10-second pending window and the 2,000,000 character limit (`MAX_HANDOFF`) stay.
- Worker `onMessageExternal`: accepts only senders whose `sender.url` origin is `https://morph.alexfix.dev` (and a dev origin in dev builds), accepts only `take` with a known id, returns the payload, deletes it.
- If `chrome.runtime.sendMessage` is not available (Morph in a plain tab without the extension, or a Brave/Edge difference), Morph shows the "no longer available" state.

### How the image reaches the extension

This is the least settled part. With no host permissions the service worker cannot freely `fetch(info.srcUrl)`: a cross-origin fetch needs the image host to send CORS headers, which most sites do not. Options in order of preference:

1. `data:` addresses: `srcUrl` contains the bytes. Works.
2. Same-site or CORS-enabled images: `fetch(srcUrl)` from the worker succeeds. Credentialed images behind a login may fail.
3. After the click, `activeTab` is granted for that tab, so `chrome.scripting.executeScript` could run in that tab to read the image from the page (for `blob:` addresses and same-origin images). This needs the `scripting` permission (no install warning, but one more line for the review and one more thing to justify). A page-context fetch obeys the same CORS rules, so cross-origin images still fail.
4. Otherwise pass nothing and let Morph show "Morph could not read this image" with a drop zone (screen 09). Honest and safe, but a common case on image-heavy sites.
5. An **optional host permission** requested at the moment of the click for the image's host (`chrome.permissions.request`) would make 2 work almost everywhere. It adds a permission prompt per site and changes the store statement from "no host permissions" to "no host permissions by default". This is the most important decision for the user (open question 1).

For selected text, `info.selectionText` is enough for the common case. Two things are not verified: Chrome may collapse some whitespace or newlines (matters for code and tables) and may cap the length. If either matters, `activeTab` plus `scripting.executeScript` returning `window.getSelection().toString()` gives the exact text at the cost of the `scripting` permission.

## Permissions

| Permission | Why | Install warning (expected, verify) |
| --- | --- | --- |
| `contextMenus` | Menu entries on selections and images. | None |
| `sidePanel` | Show Morph beside the page. | None |
| `activeTab` | Read the selection or image of the one tab where the person clicked a Morph entry, once. | None |
| `storage` | Settings in `storage.local`; the one-time payload in `storage.session`. Not `storage.sync`: nothing goes to the browser account. | None |
| `scripting` | **Only if** exact selection text or `blob:` images are needed (see above). | None |
| `omnibox` (manifest key, not a permission) | `m` keyword. | None |
| `externally_connectable` (manifest key) | Lets Morph, and only `https://morph.alexfix.dev/*`, ask the extension for a one-time payload. | None expected; verify |
| Host permissions | **None.** Optional per-site only if open question 1 is answered yes. | |

The issue lists `contextMenus`, `sidePanel`, `activeTab`. `storage` and possibly `scripting` are additions that are needed in practice (settings, session hand-over); neither produces an install warning but both have to be justified in the store form and are flagged for the user's approval.

## Privacy statement and store text

The exact text blocks are in `08-first-run-and-store.html` and are repeated here so the review sees them in the document.

**Short description (105 of 132 characters)**

> Right-click an image or selected text to open it in Morph. Private, on-device tools: nothing is uploaded.

**Single purpose**

> Open the text or image the user selects on a web page in the Morph tools (morph.alexfix.dev), from the right-click menu, the side panel, the toolbar button and the address-bar keyword.

**Permission justifications**

- `contextMenus`: Adds the Morph entries to the right-click menu for selected text and for images. This is the extension's main way to start.
- `sidePanel`: Shows Morph in the browser's side panel, next to the page the user is reading, so they can use a tool without leaving the page.
- `activeTab`: When the user clicks a Morph menu entry, reads the selected text or the clicked image of that one tab, once, to pass it to Morph. It gives no access to other tabs and none at any other time.
- `storage`: Saves the user's settings (which menu entries to show, where to open Morph) on this device, and keeps a selection in memory for a few seconds between the click and Morph taking it. It never stores page content.

**Host permissions.** The extension requests no host permissions. It does not read, change or inject anything into the pages you visit. (Only if the open question about reading images from other sites is answered "yes": an optional, per-site permission that the user must approve, off by default.)

**Remote code.** No. All JavaScript of the extension is in the package; nothing is downloaded and run. Morph itself is a website that opens in the side panel or a tab; it is not code loaded into the extension.

**Data usage.** 
  - Does the extension collect any user data? No. None of the data-type boxes (personally identifiable information, health, financial, authentication, personal communications, location, web history, user activity, website content) is ticked.
  - I do not sell or transfer user data to third parties, outside of the approved use cases: certified.
  - I do not use or transfer user data for purposes unrelated to the item's single purpose: certified.
  - I do not use or transfer user data to determine creditworthiness or for lending purposes: certified.

**Privacy statement.** Morph for Chrome collects no data. The text or image you choose is handed from the page to Morph on your device and is processed there; it is not sent to us or to anyone else, and the extension has no analytics, accounts or tracking. The extension stores only its settings, on this device. The Morph website's own privacy statement (what the site itself does, including its anonymous usage counts that never contain your content) is at morph.alexfix.dev/privacy.

The long description is in the mockup file (1,271 characters). The privacy page of Morph gets a short "Browser extension" section in the implementation PR. Morph's own statement says it sends anonymous usage counts; when Morph runs in the panel those counts must stay content-free (they already are: tool, size, status) and must never carry what arrived from the page.

## Offline behaviour

- The extension itself (menus, options, popup, omnibox, welcome page) works offline: it is all in the package.
- The tools are Morph. A tool opens offline only if the browser has Morph cached **in the context that loads it**. A top-level tab or the installed app uses the website's service worker and caches; the framed panel (way A) uses a separate, partitioned store and may have nothing cached (see above). Way B shares the profile's cache, so tools used before keep working.
- If the panel cannot load Morph, the extension shows its own page (mockup 09): "Morph is not available right now", with "Open the Morph app" (best effort: an extension cannot launch an installed web app directly, it can only open the address, and whether that lands in the app window depends on the browser's link capturing) and "Try again", which hands the selection over again if it is still held (60 s).
- Morph's own "Offline. Saved tools still work." pill is unchanged.

## Accessibility

- Every control is a native element with a visible text label; icon-only buttons (Dismiss, settings gear) have `aria-label`.
- The Morph focus ring (3 px, `--focus`, 2 px offset) is used on every extension page; shown in the landing mockup.
- The banner is `role="status"`; errors `role="alert"`. Dismiss and the sheet respond to Escape; the sheet is a modal dialog with a focus trap and returns focus to "Choose another tool".
- The popup is a combobox and listbox with `aria-activedescendant`; settings radio groups are real radio groups.
- Contrast uses the existing Morph tokens (already checked for Morph). Browser-drawn parts (context menu, side panel header, omnibox list) are the browser's own and follow its theme and the OS settings.
- Embedded mode respects `prefers-reduced-motion` and forced colours like the rest of Morph.

## Localisation

- Morph languages: English, Deutsch, Español, Français, Italiano, Polski, Português (Brasil), Türkçe, Українська. Extension locale folders: `en`, `de`, `es`, `fr`, `it`, `pl`, `pt_BR`, `tr`, `uk` (`pt_BR`, not `pt`, is the folder name for Brazilian Portuguese).
- `chrome.i18n` (`_locales/<code>/messages.json`) for the manifest name and description, menu titles, omnibox text, popup, options and the welcome page. The store listing has its own per-language fields.
- Chrome picks the language from the browser's UI language. A per-extension override (the language row in the settings mockup) is not built in; it would need our own message loader and rebuilding the menus. Optional.
- Landing and error messages are Morph's, in Morph's dictionaries (the same `i18n.t('English text')` keys, a new `core/i18n/lang/<code>/extension.ts` file per language and the existing key spec).
- Passing the extension language to Morph (so a first visit in the panel opens in the same language): either the fragment (`&lang=de`) or Morph's existing first-visit browser-language rule, which already matches in the common case. Prefer the existing rule. Changed in #309: only `/open` still follows the browser language by itself, so content handed over opens in it as before. Any other page the extension opens (the home page, a tool without content) shows English until the person picks a language or takes the offer in the bar at the bottom. The address of a tool reached from `/open` has no language in it, so reloading that tool also shows it in English, with the offer; this is accepted. After the offer was closed `/open` is in English too.
- Menu titles are translated once and are short; German and Turkish are the longest, so the menu is checked at those widths.
- Machine-assisted wording, like the rest of Morph's translations: no native review yet.

## Testing plan

- **Unit** (extension): menu builder (settings to items), tool search and aliases, payload store (one-shot, expiry, size limits), external message validation (wrong sender, wrong id, repeated take).
- **Morph unit**: `ExtensionInbox` (fragment parsing, missing `chrome.runtime`, each failure reason), banner and dismiss behaviour (text edited or not), the new "Looks like JSON" hint and the embedded home mode.
- **End to end with Playwright and a Chromium loaded with the unpacked extension** (extensions need a persistent context; headless Chrome supports it with `--headless=new`): right-click is not scriptable in the real menu, so the click handlers are invoked through the extension's test hook; check the full handoff with a local Morph build, the history check (no payload in the URL after the hand-over), the offline page with the network cut, and a rendered side panel at 400 px (screenshot comparison against the mockups).
- **Manual matrix** before each release: Chrome stable, Edge stable, Brave; Windows, macOS, Linux; side panel, tab, installed app; light and dark; each of the nine languages for the menu and landing banner.
- **Privacy checks**: a network log of a full flow shows no request containing the selection, and no request beyond Morph's normal ones; `history` contains no payload.
- **Accessibility**: keyboard-only pass over the popup, options, sheet and banner; a screen-reader pass for the live regions.
- **Packaging**: the manifest is linted (no host permissions, the exact permission list), and a build check fails if a permission is added without a note in this document.

## Rollout

1. Agree this direction (the user).
2. Prototype in a throwaway folder: side panel navigation to Morph (way B), `externally_connectable` from a top-level page and from a frame, `frame-ancestors` with a `chrome-extension://` source, image fetch behaviour, `selectionText` fidelity, omnibox in keyword mode. Report findings on #188 before building.
3. Implement in `extension/` (own folder, own build, own tests) plus the small Morph changes (inbox, banner, embedded mode, header if way A) in the same or a preceding PR.
4. Unlisted Chrome Web Store release for the owner and testers, then public. Edge Add-ons second (same package, different id and listing, so `externally_connectable` and `frame-ancestors` need both ids).
5. Version the contract between extension and Morph (`v` field in the message); Morph tolerates an older extension and the extension an older Morph, because the two update independently.

## Store listing and review risks

- **Remote hosted content.** The extension's value is mostly a website. Reviewers may read this as a "web wrapper". Mitigation: the single purpose is the integration (context menu, omnibox, panel), the long description says what each entry does, and no code is loaded from the site into the extension.
- **Framed site (way A).** A framed website in a panel is allowed, but the "remote code" answer must be precise: the extension runs no remote code; the site runs in its own origin. If the panel navigates away to the site (way B) the statement is simpler.
- **Minimum functionality / spam rules.** The listing must not be keyword-stuffed; the store text blocks avoid that.
- **Permission justifications** must match behaviour; `activeTab` is the one a reviewer will test ("only when a Morph entry is clicked").
- **`externally_connectable`** to a single origin is normal, but is something a reviewer may ask about; the answer is in this document.
- **Trademark**: Chrome in the listing means a Chromium extension; the text uses "browser".
- Review is slow and on every update; the extension is deliberately thin so it rarely changes.

## Alternatives considered

- **Bundle the app in the extension.** Works offline everywhere and solves the framing and storage questions, but the app is tens of MB with models and wasm, every tool change means a store review, and the update path doubles. Rejected for now.
- **Bookmarklet.** Needs no store, but bookmarklets run as page code, are blocked by many sites' CSP, and a selection would be passed in a URL (history, logs) or by a pop-up. No right-click menu, no panel, no images. Fine as a footnote, not a product.
- **PWA share target (already in the manifest).** Morph accepts `title`, `text` and `url` on `/open`; this works on Android and ChromeOS share sheets and is already built. Honest evaluation for desktop Chromium: the installed web app can be a share target in the OS share menu on some platforms, but there is no right-click entry in the browser for selected text or images, the text travels in the query string (the server sees it in the access log: see option 1), and it needs the app installed. Good enough for mobile; not a substitute on desktop.
- **PWA file handlers (already in the manifest).** Solve "open this downloaded file with Morph", not "this image on the page I am looking at".
- **Protocol handler (`web+morph:`).** Would need links in pages; the user does not control pages. No.
- **Web Share API / the browser's own "Share" menu.** Chrome desktop's share does not list web apps on most platforms. Not dependable.
- **Do nothing.** Copy and paste into Morph already works, with two clicks more. The extension is a convenience, not a necessity; this is why it stays thin.

## What could not be verified (needs the prototype)

All of this comes from reading the repository and from knowledge of Manifest V3, not from running an extension.

- That the side panel can navigate to an HTTPS page (way B) and that Edge and Brave support `chrome.sidePanel` the same way.
- That `frame-ancestors` accepts `chrome-extension://<id>` and ignores `X-Frame-Options`; how the Angular service worker's cached `index.html` interacts with changed headers.
- That `externally_connectable` produces no install warning, and that it works from a framed page.
- That `selectionText` keeps line breaks and has no length cap smaller than Morph's limit.
- How many omnibox suggestions Chrome shows; whether keyword-mode input is kept from the search provider; whether `sidePanel.open` is allowed from the omnibox Enter.
- Whether Chrome adds an install-time warning for any item in the permission table.
- Whether history keeps the fragment of a panel navigation (affects option 2).
- The look of the Chromium parts (menus, panel header, omnibox) in the mockups is approximate and not taken from Chrome itself.

## Open questions for the user

1. **Images from other sites.** Allow an optional, per-site permission request for the image's host (makes image hand-over work almost everywhere, changes "no host permissions" to "none by default"), or stay strict and show the drop zone when an image cannot be read?
2. **`storage` and possibly `scripting`** in addition to `contextMenus`, `sidePanel`, `activeTab`: accepted? (`scripting` only if exact selection text or `blob:` images are required.)
3. **Header change (way A only):** accept relaxing `frame-ancestors` to the exact extension ids if the prototype shows way B does not work?
4. **Fixed menu entries** (the text menu cannot adapt to the selection) with Morph checking fit at landing: acceptable?
5. **Keyword:** `m` or `morph`?
6. **Toolbar button default:** open the side panel (one click), with the popup optional, as mocked?
7. **"Installed app" in "Open in":** keep as best effort, or drop it?
8. **Per-extension language override and a theme option:** worth the extra work, or follow the browser only?
9. **Embedded mode and the one-time hand-over in Morph** are changes to the main app (home without explainers, banner, inbox): ok to do them in the implementation PR?
10. **Edge Add-ons and Brave** (Chrome Web Store only is enough for Brave): publish to Edge at launch or later?
11. **Name and listing title:** "Morph", or "Morph: on-device file and developer tools"?
12. **The extension's tool list:** generated from `tool-registry.ts` at build time, or a hand-kept list?

## Prototype findings (2026-12-21)

A minimal MV3 extension (permissions `contextMenus`, `sidePanel`, `storage`, `activeTab`, `scripting`; `omnibox` keyword; `externally_connectable`; fixed id through a manifest `key`) was loaded into the installed **Google Chrome 159.0.8154.58** (Linux, headless) and driven over the DevTools protocol. Two local servers stood in for Morph (`http://127.0.0.1`) and for another site (`http://localhost`). The prototype files were thrown away; nothing here is in the repository.

How it was run: Chrome 159 branded builds ignore `--load-extension`, and Playwright adds `--disable-extensions`. What worked: `--headless=new --enable-unsafe-extension-debugging` plus the DevTools command `Extensions.loadUnpacked`. The id from the `key` was stable and matched the id computed from the public key. `xvfb-run` is not installed, and the one X display on this machine is the owner's desktop, so no headed window was opened. A real side panel did open in headless mode and could be inspected through DevTools (see 1).

### Verified (real Chrome)

1. **Side panel and web pages.**
   - A script inside the panel page cannot navigate it to a web address. `location.href`, `location.replace`, `location.assign`, `<meta refresh>`, `window.open(url,'_self')`, an `<a>` click and a button click (real mouse events) all ask for the navigation (`Page.frameRequestedNavigation` fires) and the panel silently stays on the extension page. The same script in an ordinary tab navigates fine. **Way B as written (panel page then `location.replace(morph)`) does not work.**
   - **`chrome.sidePanel.setOptions({ path: 'http://127.0.0.1:4310/...' })` with an absolute web address is accepted, and the panel then loads that page as its top-level document** (360x445 panel, query and fragment kept: `...?q=1#x=abc`). The page is first-party: it read the `localStorage` (and IndexedDB and Cache API) written by a normal tab of the same origin. It has no `chrome.*` of its own (`chrome.runtime.id` undefined) but `chrome.runtime.sendMessage(EXT_ID, ...)` worked from it (see 3). The documentation says `path` is relative to the extension; the absolute form is not documented, so it may change or be rejected at store review (not tested). Rendering was checked through the DOM and DevTools, not by looking at pixels.
   - A normal tab navigated from an extension page to the web page shares the origin's storage with other tabs (checked: `localStorage`, IndexedDB, Cache API all visible).
   - History keeps the fragment of such a navigation (`...#x=secret`), so option 2 of the handoff (fragment id) leaves the id in history; harmless only because the id is single-use.
2. **iframe of a remote page in an extension page.**
   - `X-Frame-Options: DENY` and `frame-ancestors 'none'`: blocked (error page; console message names the header).
   - `frame-ancestors 'self' chrome-extension://<id>`: **loads**. So Chrome accepts a `chrome-extension://` source. `chrome-extension:` (scheme only) and `chrome-extension://*` also loaded. A different id (`chrome-extension://aaaa...`) was blocked.
   - `X-Frame-Options: DENY` together with `frame-ancestors chrome-extension://<id>`: **loads**, so the CSP overrides `X-Frame-Options` as documented.
   - **Storage inside the iframe is partitioned**: the iframe saw `localStorage` null, IndexedDB empty, Cache empty, while a tab and the navigated page saw the values. This confirms the concern in way A.
   - `externally_connectable` messaging worked from inside the iframe (frame id other than 0; the sender url is the framed page).
3. **`externally_connectable`.**
   - A page at a matched origin calls `chrome.runtime.sendMessage(EXT_ID, msg, cb)` and the worker's `onMessageExternal` receives it with `sender.url`, `sender.origin` (e.g. `http://127.0.0.1:4310`), `sender.tab.id`, `frameId`. The sender url includes the fragment.
   - **The extension id is required** (omitting it throws "must specify an Extension ID"); a wrong id gives "Receiving end does not exist". The id is known by putting a `key` in the manifest; the same key gives the same id for unpacked, and the Chrome Web Store keeps the id of the uploaded item (use the store's "public key" for dev builds). Edge and other stores assign other ids, so Morph needs a list of ids.
   - A page on a non-matching host (`127.0.0.2`) has no `chrome.runtime` at all, so Morph can feature-detect with `chrome.runtime?.sendMessage`.
   - Match patterns ignore the port. For production use `https://morph.alexfix.dev/*`; the prototype used `http://127.0.0.1/*` and `http://localhost/*` (patterns need a real host, a bare `localhost:4200` is not valid). An invalid host list is the only part that changes.
   - **Install warnings**: `chrome.management.getPermissionWarningsByManifest` returned an empty list for `contextMenus`, `sidePanel`, `storage`, `activeTab`, `scripting`, `omnibox`, and for `externally_connectable` with a single https host. `optional_host_permissions` also empty. `host_permissions: ["https://*/*"]` returns "Read and change all your data on all websites" (control).
4. **Context menus, images.** The menu click itself could not be automated (native menu, no display), so the `selectionText` and `srcUrl` questions were **not** tested directly. What was measured in isolation, with the same rules the worker or an `activeTab` injection obeys:
   - Service worker `fetch()` of a cross-origin image, no host permission: **fails** (`Failed to fetch`) for an image without CORS headers, for a cookie-protected image, and for an image with `Access-Control-Allow-Origin: *` when requested with `credentials:'include'` (a CORS image fetched without credentials was not tried). `data:` URLs work (the bytes are in `srcUrl`). `blob:` URLs of the page cannot be fetched by the worker (`URL.createObjectURL` does not even exist in the worker).
   - Page context (what `scripting.executeScript` in the page would see): cross-origin `fetch()` fails without CORS; drawing the image on a canvas taints it (`SecurityError` on `getImageData`) unless the image is loaded with `crossOrigin="anonymous"` and the server sends CORS headers; same-origin `fetch` with cookies works (200), and a `blob:` URL from the same page fetches fine. Note a wildcard `Access-Control-Allow-Origin: *` is rejected for credentialed requests.
   - So with only `contextMenus` + `activeTab` (+ `scripting`): `data:` images, same-origin images (read in the page context) and `blob:` images work; ordinary cross-origin images without CORS headers do not. The optional-host-permission route (option 5) stays the only way to cover those; not tested.
5. **Sizes.**
   - `chrome.storage.session.QUOTA_BYTES` = 10,485,760. A 9 MB string stored; 10 MB and larger failed with "Session storage quota bytes exceeded". **A 25 MB image does not fit** (and base64 adds a third). Values must be JSON, so no binary.
   - IndexedDB in the service worker took a 25 MB `Blob` (quota is gigabytes).
   - `runtime.sendMessage(EXT_ID, ...)` from a page: 25 MB passed, 64 MB failed with "Message exceeded maximum allowed size of 64MiB" (limit is 64 MiB; 25 MB is fine for the message but costs memory twice).
6. **Omnibox.** The manifest key `omnibox: {keyword}` loads with no permission and no warning (see 3). `onInputChanged` / `onInputEntered` and the suggestion limit were **not** exercised (no omnibox UI in headless).
7. **`sidePanel.open`.** Without a gesture it fails with "`sidePanel.open()` may only be called in response to a user gesture". Called from an extension page after a real mouse click it succeeded and a panel target appeared. **From `contextMenus.onClicked` and from the omnibox Enter: not tested** (cannot click a native menu here); documented as allowed for context menus.
8. **Edge / Brave.** Neither is installed (`which microsoft-edge brave-browser` empty). Documentation only: Edge supports `sidePanel` in recent versions, Brave is Chromium but may have its own side panel behaviours; both need testing.

### What this changes

- **Use `setOptions({ path: 'https://morph.alexfix.dev/open#x=<id>' })` then `sidePanel.open`, not a navigating panel page.** Morph is then first-party in the panel (shared favourites, caches, model downloads, offline), needs no framing header change, and can call the extension through `externally_connectable`. Risks: the absolute path is undocumented, so the store review and future Chrome versions may refuse it; keep way A (iframe) as the fallback and ship the panel page with a "Open Morph in a tab" button. Also unverified: `setOptions` is awaited before `open`, which must still be inside the gesture; a per-tab `tabId` option for the path needs the same test in a real context-menu click.
- **Way A is possible but worse.** The header change is accepted by Chrome (`frame-ancestors 'self' chrome-extension://<id>`, with `X-Frame-Options` overridden), but storage is partitioned.
- **The recommended handoff works as designed**: one-time id in the fragment, `externally_connectable` with the key-fixed id, no install warning. Keep the id list for Chrome and Edge and the origin check on `sender.origin`.
- **Image handoff.** Store images in IndexedDB (the worker) or pass them in one message; do not use `storage.session` for anything over about 9 MB. Cross-origin images without CORS need the optional host permission (or a "drop it here" fallback).

### Not tested

Real context-menu click (`selectionText` newlines, length cap, `srcUrl` on real pages, `sidePanel.open` inside `onClicked` or the omnibox), omnibox suggestions and the suggestion count limit, `activeTab` grants, how the panel looks (no pixels checked), the Angular service worker inside a panel or frame, Edge and Brave, and the Web Store review of an absolute `setOptions` path.

## Implementation (#188)

The extension is in `extension/` (TypeScript, esbuild, vitest; see `extension/README.md`). It follows `docs/design/extension/protocol.md` exactly. Where it differs from the proposal above:

- **No `storage` permission.** Settings, the recent-tools list and the one-time payloads are in the extension's own IndexedDB, which needs no permission and works in the worker and the extension pages. Permissions are `activeTab`, `contextMenus`, `scripting`, `sidePanel`. `scripting` is included because blob: and same-site images behind a login can only be read inside the clicked page (prototype finding 4); it is used only after a click on an image. Settings changes reach the worker through `runtime.sendMessage`.
- **Optional host permission** (open question 1, answered yes by the owner's brief): `optional_host_permissions` `https://*/*` and `http://*/*`, requested only from the "Allow reading images from other sites" button on the settings page (not per click), and used for the credentialed retry of the worker's fetch. Store text in `extension/store/listing.en.txt` is changed accordingly (no `storage`, `scripting` added).
- **Side panel**: way B as found by the prototype: `sidePanel.setOptions({ tabId, path: <absolute Morph address> })` then `open({ tabId })`, per tab so the one-time id is not reused by other tabs, with a tab as the fallback. No iframe and no header change.
- **No alarms**: expired payloads are swept when the worker starts and on every take; a take checks the age as well.
- **Open before reading**: the side panel is opened immediately and a slow image is read in parallel (a take that arrives early waits), so `sidePanel.open` stays inside the click's gesture.
- **Welcome page**: built later (#317), see `2026-12-29-extension-welcome.md`.
- **Not built**: the offline page of mockup 09, and a language override (the language follows the browser). The toolbar button opens Morph's home (side panel or tab) unless the popup is switched on.
- **Mode is carried by the tool name.** Entries that differ only by mode have their own `tool` name (`ocr`, `photo`; `base64`, `jwt`, `hash`), which Morph's tool-map turns into tool and mode (`base64` opens Base64 decode). The table is in protocol.md; a test in `extension/test/tool-ids.test.ts` checks the names against `web/.../tool-map.ts`.
- **Integrated and run in Chrome 159 (headless, real dev id)**: text to JSON, Base64 decode, JWT, Hash, Compare (text on the left), URL, no tool (picker), image to Background remover and Image toolkit (OCR and default), unreadable image (drop zone), second use ("already used or expired"), and the side panel path (`sidePanel.setOptions` + `open` inside a gesture): the panel page loaded Morph, the handoff completed there. No fragment in the address or history, no content in localStorage or any network request.

## Side panel, checked with real input (#282)

Real mouse and keyboard in headed Chrome 159 (Linux) showed that content was lost and that a tab often opened instead of the panel. Measured with a small probe extension:

| `sidePanel.open` called | Result |
| --- | --- |
| in the event's own turn (menu, shortcut, address-bar Enter, a page's message after a drag, the popup's message) | opens |
| in the callback of one extension API call made in that turn, also when the call failed (`captureVisibleTab`, `executeScript`, `tabs.query`, `action.getBadgeBackgroundColor`), and when the event woke the worker | opens |
| after the **promise** of such a call | refused |
| after IndexedDB | refused |
| in a second, nested callback | refused |

`sidePanel.setOptions` with another address reloads a panel that is open; with the same address it does nothing; with only another fragment it is a jump inside the page. `sidePanel.onClosed` (Chrome 142) fires when the panel is closed, not when the person switches tabs.

What follows from it:

- **Nothing is awaited before `sidePanel.open`.** The settings are in memory, or come from a copy the browser keeps while the worker sleeps: the badge colour of the toolbar button, never visible because no badge text is set. It holds two choices ("Open in", "Send the picture to"), no content, and needs no permission. Rejected: opening the panel first and closing it again when the setting is "New tab" (a flash on every such click).
- **Screenshots** open the panel in the capture's own callback. The picture exists by then, so the panel cannot change it or the region's coordinates.
- **The panel's address is reset when the panel closes**, not when Morph takes the payload. The reset exists so that a reopened panel does not load a used id. Without `onClosed` (Chrome 116 to 141) there is no reset after a take; a reopened panel can then say that the content is no longer available, but never shows it again.
- **A newer hand-over is never reset.** `onClosed` names the tab but not the id (its path comes without the query and fragment), and can arrive while the next hand-over is opening. So the reset leaves an id that Morph has not taken yet, and gives way to an address set after its check began. An id that was never taken is reset when its payload expires.
- **Region checks** run next to the capture: the picker was armed, and the tab is in front before and after the picture. Otherwise the picture is dropped.
- **What cannot be fixed:** the first event before the settings copy is written (right after an install or a browser start) may still open a tab, as may a browser that refuses the panel for another reason. The content arrives there.

## Screenshot and region capture (#193)

A tab screenshot or a dragged region goes to OCR, the Background remover or the Image toolkit through the same one-time handoff. No new permission (`activeTab`, `scripting`, and the `commands` manifest key). Details, privacy and open points: `docs/design/2026-12-22-extension-capture.md`. The non-goal "screenshots; select an area of the page" above is superseded by it.

## Store submission (#200)

- The store texts are in `extension/store/`: one listing per language, and `dashboard.en.txt` for the Privacy tab. The steps are in `docs/extension-publishing.md`. They replace the text blocks above and in mockup 08.
- The data-usage answer changed from "nothing ticked" to **Website content**. Google's User Data FAQ (question 3) requires disclosure even when data is only handled on the device. The listing no longer says that the extension "collects no data"; it says what is read, when, and that nothing is uploaded.
- The listing no longer calls the extension a "launcher". The store's Minimum Functionality policy refuses extensions whose single purpose is to launch a website, so the text describes what the extension does itself: reads the selection, takes screenshots, writes the result back.
- The listing no longer says "open source": the source is public, but `LICENSE` reserves all rights.
- The privacy page now says that the extension keeps a selection in its own storage until Morph takes it (it said "in memory only"), what else it keeps and requests, and carries the Limited Use statement.
