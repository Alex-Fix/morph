# Publishing the browser extension

How to put the Morph extension on the Chrome Web Store, step by step. The store item already exists as a draft, id `mhjaaekinpgomcahnpajockmnbookajk`. Only the owner submits.

Store texts: `extension/store/`. Images: `~/morph-store-assets/` on the owner's machine (not in the repository).

## 1. Release Morph first

Do this **before you submit**, not only before you publish. The reviewer tests the extension against https://morph.alexfix.dev. On 2026-12-22 that site ran v0.1.1, which cannot receive anything from the extension, lacks some of its tools (Remove background, OCR) and has no extension section on its privacy page. The store refuses extensions that do not work.

1. Merge everything that belongs to the release and wait for CI on `main`.
2. Tag the release on `main` (for example `v0.2.0`) and push the tag. `.github/workflows/images.yml` builds and pushes the images. It needs the repository variable `SITE_URL`.
3. Deploy the new images (deployment repository).
4. Check the live site:
   - https://morph.alexfix.dev/version.txt shows the new version.
   - https://morph.alexfix.dev/privacy has the "Browser extension" paragraphs, including "limited use".

`STORE_LISTING_LIVE` is already `true` (owner, 2026-12-24), so this release shows the "Get the extension" tile and menu entry. Until the listing is published, their link finds nothing in the store.

## 2. Get the store zip

1. GitHub, Actions, workflow **CI**, the newest green run on `main`.
2. Under Artifacts, download **`morph-extension-store`** (kept for 30 days).
3. Unzip the download **once**. Inside is `morph-extension-<version>-store.zip`. That inner file is what you upload.

With the command line, `gh run download <run id> -n morph-extension-store` gives you the inner zip directly.

Never upload:

- `morph-extension-dev` or a `-dev.zip`: it has a fixed key, accepts a local Morph and contains a test hook.
- `extension/dist/` or a zip of it: `npm run build` and `npm run check` leave the development build there.
- GitHub's outer download, which has no `manifest.json` at its top level.

To check a zip: `unzip -p <file> manifest.json`. The store build has no `key`, and `externally_connectable` lists only `https://morph.alexfix.dev/*`.

## 3. Test before you submit

**Against the dev site** (possible before the release):

```
cd extension
npm ci
MORPH_ORIGIN=https://192.168.0.111:4200 npm run build
```

Load `extension/dist` at `chrome://extensions` (Developer mode, "Load unpacked"). Open the dev site once in the same browser and accept its certificate.

**Against the live site** (after the release). Production Morph answers only the store id. The dev zip and an unpacked store zip have other ids, so both would fail there. Give a test copy the store id:

1. Unzip `morph-extension-<version>-store.zip` into a new folder.
2. In that copy's `manifest.json`, add `"key": "<STORE_PUBLIC_KEY>"`. The value is in `web/src/app/core/extension/extension-ids.spec.ts`. It is a public key, not a secret.
3. Load the folder unpacked. Chrome must show the id `mhjaaekinpgomcahnpajockmnbookajk`.
4. Remove it when you are done. Do not upload this copy.

Test with a real mouse and keyboard; automated tests could not cover these:

- [ ] Right-click selected text, an image, an empty part of the page, and a link. The side panel opens with the content.
- [ ] "QR code of this page" and "QR code of this link"; scan one with a phone.
- [ ] Do one of these again with the panel still open: the new content replaces the old and stays.
- [ ] Wait a minute (the extension goes to sleep), then use a menu entry or Alt+M: the side panel opens, not a tab.
- [ ] Right-click a picture that is a link: one "Morph" item. Right-click a mail link: no Morph item.
- [ ] Alt+M with text selected, Alt+Shift+M, Alt+Shift+V, and Alt+Shift+S (drag a rectangle). Also "Capture a region…" from the page's right-click menu.
- [ ] Select text in a text field, right-click, "Hash (SHA-256)", then "Put result back".
- [ ] `m`, a space and `json` in the address bar. `m edit` only suggests tools ("Edit a CSV file", "Markdown editor"); Enter opens the picker with the word as text.
- [ ] `m merge pdf`: the first row says "Merge PDFs"; Enter opens the PDF tool on its Merge tab in the side panel.
- [ ] `m 10 km to miles`: the first row is "10 km = 6.213711922 mi"; Enter opens the unit converter filled in, in the side panel, also after a minute without using the extension.
- [ ] With the popup switched on (settings page): copy a picture, press Ctrl+V in the popup, "Copy the text from a picture"; Morph opens in the side panel with it. Again with some JSON.
- [ ] `m screenshot` on a web page: Enter starts the region picker; drag, and the picture opens in Morph. Again, but click the page and press Escape: the picker goes away.
- [ ] `m qr page` on a web page: Enter opens the QR code of that page's address.
- [ ] Start Chrome in another language (for example `google-chrome --lang=de --user-data-dir=<new folder>`; on Linux with `LANGUAGE=de`, on macOS set Chrome's language in the system settings) and load the extension: the hint after `m` and a space is in that language, `m pdf verkleinern` opens the Compress tab and `m bildschirmfoto` starts the region picker.
- [ ] Settings page: allow and stop "Allow reading images from other sites", hide a menu entry, switch the toolbar button to the popup.

## 4. Account

In the [developer dashboard](https://chrome.google.com/webstore/devconsole), signed in with the account that owns the draft:

- [ ] **Registration fee** (one time). A draft exists, so this is probably paid.
- [ ] **2-Step Verification** on that Google account. The store requires it before you can publish or update.
- [ ] **Publisher name** (Account page). Shown as "Offered by".
- [ ] **Contact email** (Account page): add it, then click the link in the verification email. It is shown publicly on the listing, so choose an address you are happy to publish. Review results go to the account's own email.
- [ ] **Trader declaration** (EU rules): declare whether you act as a trader or a non-trader. Only you can answer this. For a trader, Google verifies name and contact details and shows them on the listing.

## 5. Fill in the draft

Open the item in the dashboard.

**Package**: upload the inner store zip. Do this even if the draft already has a package, because that one is older. A new package needs a higher version than the last one; this is why the version went from 0.1.0 to 0.1.1. The current version is 0.2.0 (search, actions, unit answers, paste and the welcome page, #314–#319). If the dashboard still refuses it, see "Updates".

**Store listing**

| Field | Value |
| --- | --- |
| Title, summary | Come from the package. |
| Description | "Detailed description" block of `extension/store/listing.en.txt`. Then choose each other language and paste its file. |
| Category | Tools |
| Language | English |
| Store icon | `extension/icons/icon-128.png` |
| Screenshots | `screenshot-1` to `screenshot-5` (1280x800), in that order. See the note below. |
| Small promo tile | `promo-small-440x280.png` |
| Marquee promo tile | `promo-marquee-1400x560.png` |
| Official URL | Optional. Needs `morph.alexfix.dev` verified in Google Search Console with the same account. |
| Homepage URL | `https://morph.alexfix.dev` |
| Support URL | `https://morph.alexfix.dev/feedback` |
| Mature content | Off |

- **Portuguese:** the package uses the folder `pt`, but the store lists only Portuguese (Brazil) and Portuguese (Portugal). The dashboard may not offer Portuguese at all. If it offers Brazil, paste `listing.pt.txt` there. If not, skip it.
- **Screenshots:** one is required, five are allowed. They show Morph in a full tab. Screenshot 4 is Morph's own quick search (Ctrl+K), not the extension's popup, and screenshot 5 is the home page. While you test, take one real screenshot of a page with the side panel open (1280x800) and use it first, in place of number 5. The store asks for the actual user experience.

**Privacy** (all texts in `extension/store/dashboard.en.txt`)

| Field | Value |
| --- | --- |
| Single purpose | "Single purpose" block |
| Permission justifications | One block each: `contextMenus`, `sidePanel`, `activeTab`, `scripting`, and "Host permission" |
| Remote code | "No, I am not using remote code" |
| Data usage | Tick **Website content** only, then all three certifications |
| Privacy policy URL | `https://morph.alexfix.dev/privacy` |

**Distribution**: free, visibility Public, all regions. **Private** (trusted testers) lets you try the real store install first, but it goes through the same review.

**Test instructions**: "Test instructions" block.

## 6. Submit

1. Click **Submit for review**.
2. In the dialog, **clear** the box that publishes automatically after review. You then publish yourself, within 30 days of approval; after that it goes back to a draft.

Google says most reviews take a few days, some a few weeks. Broad host patterns, even optional ones, can make it longer. After three weeks, contact developer support.

If it is refused, the email names the policy. The likely points:

- **Minimum functionality.** The store refuses extensions that only launch a website. Answer with what the extension does itself: reads the selection, takes screenshots, makes the hand-over, writes the result back.
- **Host permission too broad.** It is optional and off by default, and the image can be on any site.
- **The side panel shows a web address.** Chrome accepts this, but the documentation describes only paths inside the package.

## 7. After approval

1. Check that production Morph is still the release from step 1 or newer, then click **Publish**.
2. Install from https://chromewebstore.google.com/detail/mhjaaekinpgomcahnpajockmnbookajk and repeat the short test. Remove the unpacked test copy first; it has the same id.
3. Check that the link in Morph's "Get the extension" tile now opens the listing. No new Morph release is needed.

## Updates

1. **Release Morph first** whenever the extension sends something new: a tool id in `src/tools.json`, a menu entry or a protocol change. An older Morph does not know the new tool.
2. Raise the version: `cd extension && npm version patch --no-git-tag-version`. Merge it and wait for CI.
3. Upload the new inner store zip, update the texts if behaviour or permissions changed, and submit. Every update is reviewed. Users keep the old version until the new one is published.
4. A new permission needs the owner's decision, a justification in `dashboard.en.txt`, and may make Chrome ask every user again.

## Edge Add-ons (later)

Edge users can already install from the Chrome Web Store. A separate Edge listing needs one change in Morph first:

1. Register in Microsoft Partner Center (Edge program) and upload the same store zip.
2. Edge assigns **its own id**. Add it to `STORE_EXTENSION_IDS` in `extension-ids.ts` and to its spec, then release Morph. Without this, the Edge copy gets no answer from Morph. Do it before you submit there.
3. Reuse the listing texts, the privacy answers and the images. The logo is 1:1, at least 128x128 (300x300 recommended).
4. The "Get the extension" tile links to the Chrome Web Store only (`STORE_LISTING_URL`). A separate Edge link would be a new ticket.
5. Test in Edge first: the side panel and the shortcuts have not been run there.
