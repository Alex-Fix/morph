# Extension: pinned and recent tools in the context menu (design note)

Date: 2026-12-22 · Issue #196 · Builds on `2026-12-21-browser-extension.md`, `extension/protocol.md` and the capture, put-back and shortcut notes. A short note instead of mockups: the only new UI is one section ("Your tools") on the settings page, in the existing section style (a heading, a help line, a checkbox row, a button).

## What it is

The right-click menu shows up to five "Open in <tool>" entries first, taken from the tools the person pinned (starred) in Morph and then the tools used recently, instead of only the fixed list. The fixed entries stay below them.

- A tool that takes text (`json`, `yaml`, `data`, `query`, `format`, `types`, `encode`, `hash`, `qr`, `text`) is offered when text is selected, and opens it with the selection.
- A tool that takes a picture (`image`, `photo`, `bgremove`) is offered on an image, and opens it with that image.
- Any other tool (PDF, CSV, ...) is offered on a plain page and opens that tool with no content.
- Titles use the tool's English name from the tool list ("Open in JSON formatter"); the "Open in" part is translated in all nine languages. Translating tool names would need Morph's dictionaries in the extension, which is not worth the size.

## How Morph tells the extension

New v1 message, Morph to extension (`docs/design/extension/protocol.md`, "Pinned and recent tools"): `{ v: 1, type: 'morph.tools', pinned: string[], recent: string[] }`, answer `{ ok: true, v: 1 }` or `{ ok: false, v: 1, error: 'unsupported' }`. It carries tool ids only. Morph sends it 1.5 seconds after the lists changed (a burst of stars is one message) and once when it starts, only when it can reach an accepted extension (`chrome.runtime.sendMessage` exists); the extension ignores a message that changes nothing, so a page load does not rebuild the menu. An older Morph never sends it (the menu stays fixed); an older extension answers `unsupported` or nothing, and Morph ignores the answer.

## Rules in the extension

- Sender: only an allowed Morph origin gets an answer (the same check as take and put-back); any other sender gets no answer and nothing is stored.
- Validation: a message with the wrong version, type or list types, or more than 100 entries in a list, is `unsupported`. Otherwise entries that are not plain id strings are dropped, then ids that are not in the extension's tool list (`tools.json`) are dropped, duplicates removed, and each list kept at 24 at most. The menu shows five.
- Storage: IndexedDB `kv` key `synced`: `{ pinned: [...], recent: [...] }`, validated again on read. Ids only: no content, host or file name; never sent anywhere and never in stats.
- Rebuilds: one queue (`applyAll`) runs removeAll and the creates one rebuild at a time; ids are unique by construction (`tool:<id>:<kind>`, each tool once). Messages are handled one after another, so the last one wins. A click is checked again: only a tool in the list and a kind it takes (`findEntry`).
- Settings page, section "Your tools": a checkbox "Show my pinned and recent tools first" (default on) and "Forget the tools Morph sent". Turning the checkbox off also forgets the list, and while it is off the extension stores nothing. "Reset to defaults" clears the list as well.
- No new permission and no host permission.

## Decisions for the owner

- Default on (it only ever holds tool names). Say if it should be opt-in.
- Five entries at most, so the menu stays short; pinned before recent.
- English tool names in the titles.
- The list is not shared between browser profiles or devices; each extension follows the Morph it talks to.
- Not tested: a real Morph page talking to the installed extension in a store build (the store extension id is not set yet in `extension-ids.ts`; only the dev id sends).
