# Get the extension: store id and a "Get the extension" tile (design note)

Date: 2026-12-22 · Issue #199 · Builds on `2026-12-21-browser-extension.md` and `extension/protocol.md`. Mockup: `extension/10-get-extension.html` (approved).

**Status:** built. PR 1: the ids (`web/src/app/core/extension/extension-ids.ts`, its spec and the docs). PR 2: the tile, the menu entry and the presence check. `STORE_LISTING_LIVE` has been true since 2026-12-24: the owner chose to show the link before the listing is public.

## The store id

- The Chrome Web Store gave the extension the id `mhjaaekinpgomcahnpajockmnbookajk` (`CHROME_STORE_ID`). It becomes the only id a production build of Morph accepts: `STORE_EXTENSION_IDS = [CHROME_STORE_ID]`. Before, the production list was empty, so the store build could not hand anything over on morph.alexfix.dev.
- Development builds try the dev id (`ndmgkmeiackklakhpkofebmjhapeffej`) first, then the store id. The production list never holds the dev id.
- The same file holds `STORE_LISTING_URL` (`https://chromewebstore.google.com/detail/<id>`), `STORE_LISTING_LIVE` and `MORPH_ORIGIN` (`https://morph.alexfix.dev`). The first three are used by the tile and the menu entry; only the specs read `MORPH_ORIGIN`.
- Specs check: the exact store list; that every id matches `EXTENSION_ID_PATTERN`; that the production list equals the store list and holds no dev id; that the dev list is the dev id followed by the store id; that `STORE_LISTING_LIVE` implies a non-empty production list; that `MORPH_ORIGIN` equals `MORPH_ORIGIN` in `extension/src/origins.ts`; and that the store item's public key (a string constant in the spec, not a `.pem` file and not in the manifest) derives `CHROME_STORE_ID`, the same way the dev key derives the dev id.
- The extension needs no change: `origins.ts` and the store manifest's `externally_connectable` already match only `https://morph.alexfix.dev`.

## The tile and the menu entry (PR 2)

- A "Get the extension" tile on the home page and an entry in the menu, shown only on desktop Chromium when the extension does not answer. Feature check through `navigator.userAgentData` (brands, `mobile`, `platform`); no user-agent string parsing. Browsers without `userAgentData` see nothing.
- Hidden once the extension answers or the person dismisses the tile. Dismiss is stored as `localStorage` `morph.extension-tip = 'dismissed'`: validated in `BACKUP_KEYS` like the other keys, and listed on the privacy page in all languages. The menu entry stays after a dismiss.
- The link opens `STORE_LISTING_URL` with `rel="noopener noreferrer"` and `target="_blank"`. A link is not a fetch, so there is no new CSP origin.
- Production shows the tile only when `STORE_LISTING_LIVE` is true; it was to stay false until the listing is public, and the owner turned it on earlier (2026-12-24). Development builds ignore the flag.

## Presence check (PR 2)

- Morph sends a content-free `{ v: 1, type: 'morph.ping' }` with `chrome.runtime.sendMessage`, only when `chrome.runtime` exists (the page is in the extension's `externally_connectable`) and at least one id is accepted.
- Any valid answer means present. The current extension answers `unsupported` to an unknown type, which also means present; a later extension may answer the ping itself (an extension test covers it). No answer within 8 s means absent.
- The browser adds the page's address to every message (`sender.url`), and a share to the installed app opens `/open?text=...`. Chrome keeps the address the page was **loaded** with, even after `history.replaceState` (seen with Chrome 159 and the real extension), so waiting until the Open page has cleaned the address does not help. When the page was loaded with a filled `title`, `text` or `url` parameter, Morph therefore sends the extension nothing at all until the next full page load: no ping, no tool lists, no take and no put-back. The rule sits in the one place that sends (`ExtensionBridge`, `SHARED_LOAD` in `shared-load.ts`). On such a page load, where `chrome.runtime` exists, the answer stays unknown, so neither the tile nor the menu entry shows.
- If the answer is not known about 1 s after the home page opens, the tile does not appear on that visit (it would push the tools down); it shows on the next visit to the home page.
- No stats: neither showing the tile nor clicking it is recorded. Nothing about the page, files or content is sent.

## Security

- The store id widens whom production Morph trusts: before, no extension; now the store item.
- Residual risk: an id derives from a public key, so an unpacked copy carrying that key gets the same id. It can only talk to Morph from a browser where someone installed it, and everything it sends is validated as before (`extension-protocol.ts`). Such a copy would also receive what Morph sends to that id: the one-time id, put-back text and the pinned and recent tool lists.
- A hijacked publisher account could ship an update that sends crafted content (validated, shown only as text or as a checked image) and receives put-back text and tool lists. Protect the Google account behind the listing with 2-step verification.

## Build split

1. PR 1: ids, specs and docs (this PR).
2. PR 2: tile, menu entry, presence service and ping, the storage key in `BACKUP_KEYS`, the privacy page, i18n in all languages, the extension ping test.
3. The one-line PR that sets `STORE_LISTING_LIVE = true` (made on 2026-12-24, before the listing was public).

## Owner decisions (approved 2026-12-22)

1. Flag approach A: `STORE_LISTING_LIVE` in code, false in production until the listing is public; development builds ignore it.
2. The id goes first, as its own PR.
3. Keep the menu entry after the tile is dismissed.
4. No stats for shows or clicks.
5. Show on all desktop Chromium browsers.
6. "Open in side panel" and the settings link move to a new Backlog ticket: a page cannot call `sidePanel.open`, and a web-accessible options page would be a fingerprinting surface.
7. Commit the store item's public key so a spec derives the id: done. The owner supplied the key from the dashboard's Package tab; it lives only as `STORE_PUBLIC_KEY` in `extension-ids.spec.ts`.
8. A late answer does not pop the tile in (1 s limit); it shows on the next home page visit.
9. The German home page and menu text uses "Sie".

## Implementation notes

- PR 1: `CHROME_STORE_ID`, `STORE_EXTENSION_IDS`, `STORE_LISTING_URL`, `STORE_LISTING_LIVE` (typed `boolean` so later checks are not narrowed to a constant) and `MORPH_ORIGIN` in `extension-ids.ts`; the specs listed above in `extension-ids.spec.ts`. README, `extension/README.md` and `protocol.md` updated.
- PR 2: `get-extension.ts` (`isDesktopChromium`, `listingShown`, and the `GetExtension` service: one check per page load, dismissal), `extension-tip.ts/.scss` (the tile; container queries: below 760 px of tile width the button moves under the text, with an 8 px right margin, because the text column got too narrow in windows around 930 px in fr, de and pt; below 360 px, a 320 px window, the text also runs under the close button; `:host` is `display: contents`, so a hidden tile leaves no gap), `ExtensionBridge.isPresent`, `pingRequest` and `isPresenceAnswer` in `extension-protocol.ts`, and the menu entry in `app.html`.
- The platform is an allowlist (Windows, macOS, Linux, Chrome OS, Chromium OS), because an Android tablet reports `mobile: false`. A phone browser set to "Desktop site" can claim to be Linux and would see the tile.
- The ping is sent only where the tile could show, so production sends none while `STORE_LISTING_LIVE` is false. All accepted ids are asked at the same time; the first valid answer (`v: 1` and a boolean `ok`) wins.
- "Next visit" means the next time the home page opens in the same page load, because the result is not stored. After a full reload the check starts again.
- A person who installs the extension while Morph is open sees the tile until the next reload, because Chrome adds `chrome.runtime` to a page only when it loads.
- `morph.extension-tip` is in the settings backup; only the exact value `dismissed` is restored.
- Since #226 (owner decision, 2026-12-22) the tile sits below the search box, above the tool cards, and is hidden while the visitor searches so it does not separate the box from its results. Since #306 it stands below the "All tools" heading; the file area, Favorites, Recently used and, on wider windows, the info tiles come between the box and the tile.
- The German menu, home page and welcome dialog now use "Sie" (`lang/de/shell.ts`). The Guide, the tour, the tool pages and the extension followed in #230; `core/i18n/keys.spec.ts` and `extension/test/locales.test.ts` now reject "du" forms.
- `shared-load.ts` reads the address when the app's code is first evaluated, before the router runs. The tool lists (`morph.tools`, #196) had the same leak before this change; the shared rule in `ExtensionBridge` fixes both.
