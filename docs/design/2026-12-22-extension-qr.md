# Extension: QR code of this page or link (design note)

Date: 2026-12-22 · Issue #198 · Builds on `2026-12-21-browser-extension.md`, `extension/protocol.md` and the sync note. A short note instead of mockups: the only new UI is two menu entries, one settings group and a screen reader announcement; all use existing patterns.

**Later change:** #314 to #316 added "QR code of this page" as a search action in the address bar and the popup; there the address comes from the tab (`activeTab`), only when the action is chosen (`2026-12-29-extension-search.md`).

## What it is

Right-click an empty part of a page and choose Morph, then **QR code of this page**; or right-click a link and choose **QR code of this link**. Morph opens (side panel or tab, as set) on the QR code tool with the address in the text box and the code drawn, ready to scan with a phone or to save as PNG or SVG.

## How it works

1. Two menu entries (`page-qr`, context `page`, address from `info.pageUrl`; `link-qr`, context `link`, address from `info.linkUrl`). No item has a parent of our own (#282): the browser puts the items under one "Morph" when two or more fit the click, and shows a single one directly. So a plain link shows "QR code of this link" in the menu itself, a linked image or a selected link text shows one "Morph", and mailto:, tel: and javascript: links, or links while the entry is off, show nothing. Both items can be switched off on the settings page ("On the page", "On a link"), like the other entries; they are not "always" entries. A short note under the groups says what is sent.
2. The click builds a text payload with `tool: 'qr'` and uses the existing one-time handoff: random 128-bit id, 2 minutes, taken once, `<morph>/open#x=<id>&tool=qr`. The address is never in Morph's address. `source.host` (the page's host name) shows "From the page you were on".
3. Morph already maps `qr` to its QR tool and the QR page already takes text from `Handoff`, so no Morph routing change was needed. New on the QR page: a visually hidden polite live region (`role="status"`, always in the page, empty at first) that is filled 250 ms after the first render with "QR code made for: <address>" (the first 200 characters), only when a code was actually made (not when the address is too long). It is cleared on the first edit. The banner above the tool says "Page address · <host>" or "Link address" (the answer carries `via`), not "Selection · N characters". If the address has a user name or password (`user:pass@`), a one-line note says so; nothing is removed. The address is also visible as text in the box, and the code's `alt` is unchanged.

## Which addresses are sent

- **Only `http:` and `https:`.** The menu items carry `documentUrlPatterns` and `targetUrlPatterns` (`http://*/*`, `https://*/*`), so the entries are not even offered on chrome://, file://, about:, data:, javascript:, blob: or extension pages, and not on mailto: or tel: links. The handler checks again (`isQrAddress`) in case a pattern is ever not honoured. Patterns need no permission.
- **Capped at 8,192 characters, refused never cut.** A QR code holds about 2,900 bytes, so a longer address gets Morph's "too long for a QR code" message anyway; the cap only keeps a huge address (for example a page that keeps a document in its address) out of the handoff. Over the cap the extension answers `unsupported` ("There was nothing Morph can open"), because Morph's `too_large` card talks about the 5 MB limit.
- **Not altered.** The address is what the browser reports, including a query and a fragment, written in the URL parser's own form (normally the same string). Nothing is stripped (no tracking parameters, no tokens) because a changed address could point somewhere else. The privacy statements say so, since an address can contain a secret (a magic-link token, a session in the query, a password): the person should know that the code contains all of it. The right-click only works on the page the person is looking at, and a link is the one they right-clicked.
- Credentials in an address (`https://user:pass@host/`) are passed like the rest; same reasoning.

## Privacy

- **Frames.** A click inside an iframe sends the address of the top page (`info.pageUrl`), not the frame's (`frameUrl`); a test pins it.

- Sent only on the person's click, to Morph on this device, through the in-memory handoff. Not stored by Morph, not in storage, logs or stats. The stats event is the usual `{ tool: 'qr', converter: 'extension-handoff', txt, size band }`; the QR tool's own save events now send a size band instead of the exact byte length.
- The extension does not "remember the tool last used for text" after a QR click (so the keyboard shortcut does not start opening selections in the QR tool); it does count in the recent tools like any tool opened, unless the address is refused (then no tool is named and nothing is remembered).
- **No new permission, no host permission.** The address comes from the menu click event. The extension did not need to read the tab.
- Privacy texts updated: the store privacy statement and listing, the extension README, the main README, and the website privacy page in all eight languages ("the page address is sent to Morph on your click"). The settings page note and the menu titles are in all nine extension locales.
- No injected code, so there is no event to check for `isTrusted`.

## Interaction with the other entries

- Ids: `page-qr` and `link-qr` do not collide with the synced entries (`tool:<id>:<kind>`). The QR tool may be offered by sync as `tool:qr:text` (open the QR tool with the selected text); that is a different entry on a different context, with a different title ("Open QR code"). `tool:qr:page` is not valid (the QR tool takes text), so a plain page never gets two QR items from sync. A test builds the menu with `qr` pinned and checks for duplicate ids.
- The menu cannot adapt to the click, only to its context, so a right-click on a link shows the link entry (Chrome shows "page" items only where no other context applies).
- Older Morph: `tool=qr` is accepted since the QR tool existed; an older Morph without the live region still shows the address and the code. Older extension: no entries.

## Decisions for the owner

- Changed in #282: this first had two "Morph" parents (one for links) to keep the item off mailto: links. On a linked image Chrome showed both, inside a third. Leaving the grouping to the browser solves both; the price is that a plain link shows the entry without the word "Morph" (it has the Morph icon), which the owner accepted.
- Only web addresses. Offering mailto: or tel: links as codes would be useful but sends an address or a number; a one-line change in `qr.ts` and the patterns.
- 8,192 character cap (a larger number still ends in "too long" in Morph).
- The address is not cleaned. A "strip tracking parameters" choice could be added later; it would change the address the code points to.
- Not tested: the real browser context menu (it cannot be driven in headless Chrome, the handler and the menu items were tested directly), whether Chrome offers the page entry over a link (the documented rule is that it does not), and screen reader output (the live region text was read from the DOM only).
