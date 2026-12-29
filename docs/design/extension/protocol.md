# Extension to Morph handoff protocol (v1)

Shared contract between the extension (`extension/`) and the Morph page (`/open` route in `web/`). Decisions behind it are in
`docs/design/2026-12-21-browser-extension.md` (handoff and "Prototype findings").

## Flow

1. The user picks a Morph entry in the context menu (or the omnibox, popup). The service worker builds a **payload**, stores it
   under a random one-time id (128-bit, base64url) in the worker's IndexedDB (never `storage.session` above 9 MB), and opens Morph:
   `<morphOrigin>/open#x=<id>` (also with `&tool=<toolId>` when the entry names a tool, e.g. `&tool=json`). In the side panel it uses
   `chrome.sidePanel.setOptions({ path: '<morphOrigin>/open#x=<id>' })` then `chrome.sidePanel.open({ tabId })`; if that is refused it opens a tab.
   In the side panel the address has an empty query, `<morphOrigin>/open?#x=<id>`, so that a panel that is still on `/open` loads it again (a change of
   the fragment alone would load nothing). Morph treats both forms the same and removes the fragment and the bare `?`. The extension does not change the
   panel's address when the payload is taken, because that would reload the panel; the address goes back to `<morphOrigin>/` when the panel closes.
2. `/open` reads the fragment, **immediately removes it** with `history.replaceState`, and asks the extension for the payload with
   `chrome.runtime.sendMessage(EXTENSION_ID, { v: 1, type: 'morph.take', id })`.
3. The service worker checks `sender.origin` against the Morph origins it allows, returns the payload **once** and deletes it.
   Payloads expire after 2 minutes. An unknown, used or expired id returns `{ ok: false, error: 'gone' }`.
4. Morph shows the landing state (mockups 04 and 09): a chip "From the page you were on. Nothing was uploaded", the content pre-filled
   in the suggested tool, and "Choose another tool".

## Messages (JSON only; external messaging cannot carry ArrayBuffers)

Request: `{ v: 1, type: 'morph.take', id: string }`

Response, one of:
- `{ ok: true, v: 1, kind: 'text', text: string, tool?: string, source?: { host: string }, putback?: { id: string }, via?: 'page' | 'link' | 'entered' }` (`putback`: the selection came from an editable field of the page; `id` is a one-time 128-bit id, 22 characters, for `morph.putback` below)
- `{ ok: true, v: 1, kind: 'image', mime: 'image/png'|'image/jpeg'|'image/webp'|'image/gif'|'image/avif'|'image/bmp', base64: string, name?: string, tool?: string, source?: { host: string }, via?: 'entered' }`
- `{ ok: false, v: 1, error: 'gone' | 'too_large' | 'unreadable' | 'unsupported' | 'blocked' }` (`unreadable`: the image could not be read without
  host permission; Morph then shows the drop-zone state from mockup 09. `blocked`: a screenshot was asked for on a page the browser does
  not let extensions capture (chrome:// pages, the Web Store, other extensions' pages, the built-in PDF viewer); Morph says so and shows
  the same drop zone. An older Morph does not know `blocked` and shows its message for `unsupported`, which is still correct)

`via` says where the content is from when it is not a selection or an image of the page: `page` and `link` (see "QR code of a page or link"), or `entered`: it was typed or pasted
in the extension. Such an answer has no `source`, and Morph's chip says "From the extension. Nothing was uploaded". Morph ignores any other value, and an older Morph ignores `entered`.

Limits (decimal, the same numbers in the extension and in Morph): text 5 MB = 5,000,000 bytes, image 25 MB = 25,000,000 bytes decoded (about 33.4 MB as base64, under the 64 MiB message limit). `source.host` is only the page's host name (never the URL,
the page title or the selection's surroundings) and is shown to the user, never stored or sent to stats.

## Ids

The development build's extension id is stable through the manifest `key`; the store build carries no `key`, and the Chrome Web Store holds the item's key, so its id is stable too. Morph keeps a list of accepted extension ids in one place
(`web/src/app/core/extension/extension-ids.ts`): the dev id `ndmgkmeiackklakhpkofebmjhapeffej` (from the repo key) and the
Chrome Web Store id `mhjaaekinpgomcahnpajockmnbookajk` (`CHROME_STORE_ID`, in `STORE_EXTENSION_IDS`; an Edge Add-ons id would join it).
A production build of Morph accepts exactly the store ids, never the dev id; a development build tries the dev id first, then the store id.
Specs derive both ids from their public keys.
Morph feature-detects: `typeof chrome !== 'undefined' && chrome.runtime?.sendMessage` (on pages that are not in `externally_connectable`
the `chrome.runtime` object is absent).

## Privacy rules

No content in URLs, logs, stats or storage on the Morph side after the handoff; the fragment id is removed at once; stats record
`tool`, `extension-handoff` (or `extension-suggest-<kind>` when the person took the tool Morph suggested for the text; `<kind>` is one of `json`, `jwt`, `base64`, `urlencoded`, `timestamp`, `color`, `cron`, `regex`, `csv`, `xml`, `units`), kind and size band only (content-free). The guess is made in Morph on the device; see `docs/design/2026-12-22-extension-suggest.md`.

## Tool ids (`tool`)

`tool` (in the fragment or in the response; the response wins) is a hint. Morph maps it in `web/src/app/core/extension/tool-map.ts` and shows its picker
when the name is unknown or the tool cannot take the content, so a wrong or new name is never an error.

| Menu entry (extension) | `tool` sent | Morph opens |
| --- | --- | --- |
| Format JSON | `json` | JSON formatter |
| Decode Base64 | `base64` | Hash, Base64 & JWT, Base64 mode, decode direction |
| Decode JWT | `jwt` | Hash, Base64 & JWT, JWT mode |
| URL encode or decode | `url` | Encode & decode |
| Hash | `hash` | Hash, Base64 & JWT, Hash mode |
| Compare with... | `diff` | Formatters & JSON diff, the text on the left, the right side empty |
| Remove background | `bgremove` | Remove background |
| Extract text (OCR) | `ocr` | Resize a photo, in OCR mode |
| Compress or convert | `photo` | Resize a photo, default mode |
| QR code of this page / of this link | `qr` | Make a QR code, the address as the text (see below) |
| An amount with a unit in the address bar or popup ("10 km to miles") | `units` | Unit converter, filled in (see below) |
| Pasted in the popup | see "Pasted content" below | the tool the person picked there |
| Open in Morph... (no tool) | none | the picker |
| Capture visible area / Capture a region (a screenshot, an image) | the person's choice in the settings or popup: `ocr`, `bgremove`, `photo`, or none | OCR, Remove background, Resize a photo, or the picker |

- Text names: `json`, `hash`, `base64`, `jwt`, `url`, `diff`, `units`, `urldecode` (Encode & decode, URL, decode), `timestamp` and `cron` (Timestamps, time zones and cron), `color` (Color codes), `regex` (Compare or count text, regular expression), plus any Morph tool id that takes text (`yaml`, `data`, `query`, `format`, `types`, `encode`, `qr`, `text`).
- `units` takes the text `<category> <amount> <from> <to>` with the fixed names of `core/units/units.ts` (`length 10 km mi`), never what was typed. An older Morph does not know the name and shows its picker. Design: `docs/design/2026-12-29-extension-unit-answers.md`.
- Image names: `image`, `photo`, `bgremove`, `ocr`, plus other ready Morph image tools (`datauri`).
- One name means one tool and mode; entries that differ only by mode have their own name. The omnibox sends registry ids (`m jwt` finds the tool by name).
- Failure responses carry no `tool`; Morph uses the `&tool=` of the fragment for the error states and for the drop zone after `unreadable`.
- Tests: `extension/test/tool-ids.test.ts` reads `web/.../tool-map.ts` as text and fails if a name the extension sends is not accepted there.

## Pasted content

Design: `docs/design/2026-12-29-extension-popup-paste.md`. An image or text pasted into the popup is an ordinary payload with `via: 'entered'`, no `source` and the `tool` the person picked. The popup writes it to the same one-time store as the worker and then opens Morph; the take is unchanged. Text uses the names above (`urldecode`, `timestamp`, `cron`, `color` and `regex` are new), images `photo`, `ocr`, `image`, `datauri` and `bgremove`. An older Morph shows its picker for a new name, with the tool that fits first. There is no message, no field and no permission for the clipboard.

## Opening a tool on a tab

Design: `docs/design/2026-12-29-extension-search.md`. A job chosen in the extension's address bar or popup opens `<morphOrigin>/<tool>?do=<tab>` (or `<morphOrigin>/<tool>` for a job without a tab). There is no message, no one-time id and no content: both names are fixed, from the website's job list (`core/search/jobs.ts`) and tab list (`core/search/tabs.ts`), and nothing that was typed goes into the address. Morph compares `do` with the tool's tab names, opens that tab and removes `do` from the address. An unknown name is ignored and the tool opens as usual.

## Screenshots

A capture is an ordinary `kind: 'image'` payload (PNG, or JPEG when the PNG would pass 25 MB), named `screenshot.png` or `screenshot.jpg`;
`source.host` is the host of the captured tab. The `tool` is the one set under "Send the picture to" (default: none, so the picker). A page that cannot be
captured gives `{ ok: false, error: 'blocked' }` with the same `tool` hint. There is no new message and no new field. The region picker's own
message (`{ type: 'morph.region', x, y, w, h, vw, vh }`, six numbers, from the picker in the tab to the extension's worker) never reaches Morph.

## Put the result back into the page field

Only for text that came from a selection in an editable field (`putback` in the take answer). Design: `docs/design/2026-12-22-extension-putback.md`.

Request (Morph to the extension that answered the take): `{ v: 1, type: 'morph.putback', id: string, text: string }`: `id` is the `putback.id` of the take answer, `text` is non-empty and at most 5,000,000 bytes.

Response: `{ ok: true, v: 1 }` or `{ ok: false, v: 1, error: 'gone' | 'changed' | 'inactive' | 'too_large' | 'unsupported' }`. Nothing was written in any failure.
- `gone`: the id is unknown, used or expired (30 minutes), or the tab, frame or field is no longer there or can no longer be edited.
- `changed`: the field is there, but the text that was selected is not what it was.
- `inactive`: the page tab is not the one in front (it is not the active tab of the window it is in now and focused, and the sender is not the front tab of that same focused window). The id is **kept**; the person goes back to the page and tries again.
- `too_large` / `unsupported`: the text is over 5 MB, or the message is malformed or a different version. These are decided **before** the id is taken, so the extension keeps the id. Morph also keeps it after `too_large` (a shorter result may follow), but treats `unsupported` as final (no button, the same text of failure message).
- Which answers keep the id: `inactive`, `too_large`, and `unsupported` when it comes from message validation. `ok`, `gone` and `changed` use it up (the id is taken once, before the page is touched; the page-side mark is also deleted at that moment).

Rules: the extension answers only a sender whose `sender.origin` is an allowed Morph origin (no answer at all otherwise); the id is taken once from the extension's IndexedDB; Morph holds the id only in memory, sends the result only to the extension that gave it, and never writes the id or the text to an address, storage or stats. Residual trust: any script running in an allowed Morph origin that holds the id can write once into that field, so the id never leaves Morph's memory; this is the same trust as for the content handed over. Morph waits at most 8 seconds for an answer; a slow worker could still write after Morph has shown a failure, so "Nothing was changed" is exact only for answers the extension actually sent. An older Morph ignores `putback`; an older extension sends none, so Morph shows no button.

## QR code of a page or link

Design: `docs/design/2026-12-22-extension-qr.md`. Sent from the two right-click entries, or for the page from "QR code of this page" in the address bar or popup (`docs/design/2026-12-29-extension-search.md`). No new message or field: the address is an ordinary `kind: 'text'` payload with `tool: 'qr'`, `source.host` is the host of the page, and the text answer carries an optional `via: 'page' | 'link'` (Morph's banner says "Page address" or "Link address", with no character count, and shows the page host only for a page; an older Morph ignores `via`, and Morph ignores a value it does not know). The text is the address as the browser reported it (`info.pageUrl` or `info.linkUrl` from the menu, the tab's address from the address bar or popup, put in the URL parser's own form, which is normally the same string; nothing is stripped or cut). A click inside a frame sends the address of the top page (`pageUrl`), not the frame's. The extension sends only `http:` and `https:` addresses of at most 8,192 characters; anything else is answered `{ ok: false, error: 'unsupported' }` and names no `tool` (it is not counted as a recently used tool) (Morph: "There was nothing Morph can open"). Morph's QR tool shows the text and, when the address is too long for a code, its own "too long" message. The address never goes in the fragment or in any other address.

## Pinned and recent tools

Design: `docs/design/2026-12-22-extension-sync.md`. Morph tells the extension which tools to show first in its menus. Ids only, never content.

Request (Morph to the extension, no one-time id): `{ v: 1, type: 'morph.tools', pinned: string[], recent: string[] }`: Morph tool ids (`json`, `pdf`, ...), pinned in the order of the person's stars, recent newest first. Morph sends at most 24 and 6.

Response: `{ ok: true, v: 1 }` or `{ ok: false, v: 1, error: 'unsupported' }` (a wrong version, type or list type, or more than 100 entries in a list; nothing was stored). `ok` does not say whether the list was kept: with the setting off the extension keeps nothing and still answers `ok`.

Rules: the extension answers only a sender whose `sender.origin` is an allowed Morph origin (no answer at all otherwise). Entries that are not plain id strings, are not in the extension's tool list, or repeat are dropped; each list is cut to 24. The extension keeps the lists in its own storage and shows at most five entries. Morph sends the message after a change (debounced) and once at start, only when `chrome.runtime.sendMessage` exists and never on a page loaded with shared text (see "Shared text in the address"), and ignores the answer. An older Morph never sends it; an older extension does not know the type and answers `unsupported` (or nothing), which Morph ignores. Because Morph sends the lists at every start, clearing the extension's stored list is undone by the next send; while the extension's setting is off, Morph still sends them and the extension ignores them and stores nothing.

## Presence check

Design: `docs/design/2026-12-22-get-extension.md`. Morph asks whether the extension is there, to offer the store link only to people who do not have it.

Request (Morph to the extension, no one-time id): `{ v: 1, type: 'morph.ping' }`. It holds nothing else.

Response: any object with `v: 1` and a boolean `ok` means present. The extension has no handler for the ping and answers `{ ok: false, v: 1, error: 'unsupported' }`, as for every unknown type; a later version may answer `{ ok: true, v: 1 }`. An error, a malformed answer or no answer within 8 seconds means absent.

Rules: the extension answers only an allowed Morph origin (no answer at all otherwise), and a ping uses up no one-time id and stores nothing. Morph sends it once per page load to each accepted id, never on a page loaded with shared text (see "Shared text in the address"), only on desktop Chromium where `chrome.runtime.sendMessage` exists, and in production only when `STORE_LISTING_LIVE` is true. Morph keeps the answer in memory only.

## Shared text in the address

The browser passes the page's address to the extension with every message (`sender.url`), and Chrome keeps the address the page was loaded with, even after `history.replaceState`. A share to the installed app loads `/open?title=...&text=...&url=...`. So when the page was loaded with any of these parameters filled, Morph sends no message of any type (`morph.take`, `morph.putback`, `morph.tools`, `morph.ping`) until the next full page load. It also sends nothing while the current address holds them, because the browser passes that one too (`sender.tab.url`). The extension itself never opens such an address; one that holds both shared text and `#x=<id>` gets the "no extension" message, and the id expires unused.

## Morph side notes

- The fragment is removed before the app starts (`main.ts`), so the id never stays in the address bar; the id is single-use anyway.
- Text over 5 MB and images over 25 MB are refused by Morph as `too_large` even if the extension sent them. An image whose bytes do not fit the claimed MIME type, or whose
  base64 is damaged, is shown as `unreadable` (the drop zone).
- `source.host` is shown as plain text only when it is a plain host name (letters, digits, dots, hyphens).

## Morph's Open page

- `unsupported` covers an empty selection, an address that is not sent and an image type Morph does not take, so its message names all of them ("There was nothing Morph can open").
- An `x` in the fragment that is not a usable id (cut off or mistyped) sends no message. Morph removes the fragment and shows "That link was not valid".
- Dismiss on the Open page, while the content still waits for a tool, closes only the banner: the list of tools needs the content. It is still in memory only and is forgotten when the page is left, or when newer files or shared text arrive there. Anywhere else Dismiss forgets the content at once.
- The banner always shows the whole host name (it wraps, it is never shortened), so a long host cannot pass for another site.
