# Extension: welcome page after the first install

Date: 2026-12-29 · Issue #317 · Status: approved by the owner 2026-12-29

## What it is
One page that opens in a new tab after the first install. It does not open after updates.

## UI
One column, reusing `ui.css`:
1. "Morph is added to your browser", and one sentence on what it does.
2. **Right-click** text, an image, a link or the page, then choose Morph.
3. **Address bar:** `m`, a space, then what you want, for example "merge pdf". Includes the existing warning about secrets.
4. **Keyboard:** the real shortcuts of this browser, with "Not set" where Chrome gave none, and a button to change them.
5. **Pin the button.** Hidden when it is already pinned.
6. **Privacy:** nothing leaves the device; a page is read only when you use Morph on it.
7. Buttons: "Open Morph" and "Settings".

Follows the browser's language; light and dark. Mockup: `extension/11-welcome.html` (approved). The older `08-first-run-and-store.html` lists a `storage` permission that we do not have and leaves out `scripting`.

## How it works
- In `runtime.onInstalled`, when `reason === "install"`: `tabs.create({ url: "welcome.html" })`. Neither needs a permission.
- The shortcut list moves out of `options.ts` into a shared file (`commands.getAll`).
- The pin state comes from `action.getUserSettings()`. If that fails, the tip stays.
- No website code is used. Some existing messages are reused; about 14 new ones in nine languages.

## Options

| Option | For | Against |
|---|---|---|
| **A. Page in the package (recommended)** | Works offline, no request, shows the real shortcuts | One more page to translate |
| B. Page on the website | Text can change without a store release | Every install contacts our server; cannot read shortcuts |
| C. Settings page with a banner | Least code | Settings are too long for a first look |

## Privacy
Nothing is stored or sent. No permission change.

## Tests
- Unit: opens on `install`, not on `update`, `chrome_update` or a missing reason; menus are still built.
- The locale test covers the texts.
- Browser: fresh install, unassigned shortcut, pinned and not pinned, German and Ukrainian, light and dark, keyboard only, 320 px.
- The e2e scripts must expect the extra tab, because loading an unpacked extension also counts as an install.

## Docs
Both READMEs, store listing (9 languages), the "Not built" line in `2026-12-21-browser-extension.md`, the mockup.

## Decided by the owner
Option A, and the mockup, 2026-12-29.

## As built
- The text beside each shortcut is the command's own description from the browser, as on the settings page, so it is a little longer than in the mockup.
- "Open Morph" opens a tab. The keys and the pin tip are read again when the page gets the focus; from Chrome 130 the tip goes as soon as the button is pinned.
- An unpacked extension is pinned by Chrome 159 at once, so the tip shows there only after unpinning.
- The settings page now lists the shortcuts in the same order (the browser returns them by name).

## Not built
A "try it" sample, a link to reopen the page, news after updates.

## Not verified
- Extension sync should open the page once on each device.
- Edge and Brave.
