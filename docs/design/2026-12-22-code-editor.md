# Code editor with syntax highlighting (design note)

Date: 2026-12-22 · Issue #203 · Status: approved by the owner on 2026-12-22; build tasks 1 and 2 implemented and the first review round fixed (see "Implementation notes"); translations review pending · Touches `2026-12-21-python-sandbox.md` (editor, Tab rule, "Not done" list) and `2026-12-21-sqlite-tool.md` (SQL box). Comes before #204 (JavaScript sandbox) and #205 (C# sandbox), which use it.

## What it is

One shared editor component in `web/src/app/core/code-editor/`. Any tool can use it; tools never import from each other. It gives:

- syntax highlighting, line numbers, bracket matching, undo and redo;
- Tab to indent, plus a documented way out with the keyboard (Esc, then Tab, or Ctrl+M);
- a soft wrap toggle (off by default), find (and replace), and Ctrl/Cmd+Enter to run;
- colours for each of the five themes;
- a plain textarea fallback, and a "Plain text box" switch for people who prefer it.

A small read-only variant (`app-code-view`) highlights output where it helps. In this ticket that is only the Python traceback.

The editor never stores code. It does not write code to `localStorage`, `sessionStorage`, IndexedDB or the Cache API, and CodeMirror does not either (checked, see Privacy). The only thing stored is the content-free preference `morph.editor` (two booleans, see "Preference").

In this ticket the editor goes into the Python sandbox and into the SQL box of the SQLite tool. The JavaScript and C# sandboxes adopt it in their own tickets (#204, #205) and add their language packs there. The JSON tool follows in a later ticket; regex and diff do not adopt it (see "Which tools").

## UI

No mockup (owner's decision). The ui-reviewer's screenshots of the built version are the visual check.

**Layout.**

- A small toolbar sits above the editor, aligned right, with three quiet buttons in the existing `.btn` style:
  - **Wrap lines**: a toggle with `aria-pressed`, off by default;
  - **Find**: opens the search panel and focuses its field. It is needed on phones, where there is no Ctrl+F;
  - **Plain text box**: a toggle with `aria-pressed`. When on, the editor is replaced by the plain textarea (no highlighting, Tab moves focus).
- Below that is the editor: monospace at 13 px/1.6 (16 px on coarse pointers so iOS does not zoom), the `--surface` background, a 1 px `--control-border` and a 14 px radius, matching today's textarea. The line-number gutter uses `--muted`. The active line uses `--surface-2`.
- A hint under the editor, linked to it with `aria-describedby`:
  - English: "Tab indents. To leave the editor, press Esc, then Tab. Ctrl+Enter runs. Ctrl+F finds."
  - On a Mac it says Cmd (from `core/platform`).
  - In plain mode: "Tab moves to the next control. Ctrl+Enter runs."
  - Without Run (read-only use, or a tool that does not set `runShortcut`), the "runs" part is left out.

**States.**

- **Loading.** The plain textarea (same look) is shown and already works; typing is never lost. When the editor chunk arrives, the editor takes over the value, the cursor position and the focus. From the service-worker cache this takes tens of milliseconds.
- **Ready.** The editor is shown.
- **Plain (chosen).** The visitor switched on "Plain text box": the textarea is shown. The editor chunk is not loaded at all while the switch is on.
- **Failed to load** (chunk missing, for example an old cached page after a deploy while offline): the plain textarea stays. A muted note says "The code editor could not load, so this is a plain text box. Your code runs the same." Tab is not intercepted (today's behaviour) and Ctrl/Cmd+Enter still runs. The "Plain text box" toggle is hidden in this state.
- **Language pack failed.** The editor works without colours. There is no message, because the colours are only an aid.
- **Read-only** (`app-code-view`): a highlighted `<pre>`. It falls back to plain text above 20,000 characters or if loading fails.

**Search panel.** CodeMirror's own panel, restyled with the shared input and button styles and 44 px targets on coarse pointers. Its texts are translated through CodeMirror's `phrases` facet: "Find", "Replace", "next", "previous", "all", "match case", "regexp", "by word", "replace", "replace all", "close", "Go to line", "go", "current match", "on line", "replaced $ matches", "replaced match on line $", "Selection deleted", "Control character". Esc closes the panel and returns focus to the editor.

## How it works

**Library: CodeMirror 6** (all MIT). Direct dependencies, pinned to exact versions:

| Package | Version |
| --- | --- |
| `@codemirror/state` | 6.7.6 |
| `@codemirror/view` | 6.44.4 |
| `@codemirror/language` | 6.13.1 |
| `@codemirror/commands` | 6.11.2 |
| `@codemirror/search` | 6.7.3 |
| `@codemirror/lang-python` | 6.2.1 |
| `@codemirror/lang-sql` | 6.10.0 |
| `@lezer/highlight` | 1.2.5 |

Transitive dependencies, all MIT: `@lezer/common`, `@lezer/lr`, `@lezer/python`, `@codemirror/autocomplete` (only the part the language packs reference, about 7 kB; no autocompletion is switched on), `style-mod`, `w3c-keyname`, `crelt`, `@marijn/find-cluster-break`.

Exact pins matter. Two copies of `@codemirror/state` in the tree break CodeMirror at run time ("Unrecognized extension value"), so a spec checks that `package-lock.json` holds exactly one.

**Files** (`web/src/app/core/code-editor/`):

- `code-editor.ts`: the `app-code-editor` wrapper. It has no CodeMirror import. When plain mode is off, its template is `@defer (on immediate) { <app-code-editor-host …/> } @placeholder { textarea } @error { textarea + note }`. Angular's `@defer` gives the lazy chunk and the failure state without custom loader code. When plain mode is on, only the textarea is rendered.
- `code-editor-host.ts`: builds the `EditorView`. It is the only file that imports `@codemirror/*` statically, so it and CodeMirror land in one lazy chunk.
- `code-languages.ts`: `type CodeLanguage = 'python' | 'sql' | 'javascript' | 'python-traceback'` and `loadLanguage(lang): Promise<Extension>` with one `import()` per pack. Only the packs that are used are listed, because every emitted chunk is prefetched by the service worker (see Offline). `'javascript'` (`@codemirror/lang-javascript`) came with #204, `'csharp'` (the `clike` legacy mode, re-exported by `csharp-mode.ts` so nothing else of that module is bundled) with #205.
- `code-view.ts`: `app-code-view`, read-only. It parses with the language's parser and calls `highlightCode` from `@lezer/highlight` with `classHighlighter`. That produces `{ text, cls }[]`, which the template renders as `@for` spans by interpolation, never `innerHTML`.
- `code-phrases.ts`: the CodeMirror phrase map, one `i18n.t('literal')` per text so `keys.spec.ts` sees every key.
- `code-keys.ts`: pure. It builds the hint, the platform key names and the key-binding table.
- `editor-prefs.ts`: pure parse and serialise of `morph.editor` (see "Preference"), plus a small `EditorPrefs` service (signals `wrap` and `plain`, read once, written on change).
- `code-tokens.scss`: global, imported from `styles.scss`. It holds the `.tok-*` class colours and the `.cm-*` overrides (CodeMirror's DOM is outside Angular's style encapsulation). Token colours are CSS variables set per palette in `styles.scss`, so switching theme needs no JavaScript.

**Component API (`app-code-editor`).**

| Member | Kind | Meaning |
| --- | --- | --- |
| `value` | `model<string>` | Two-way `[(value)]`. Outside changes (an example, a `.py` handoff) are applied only when they differ from the document. They go into undo history, so Ctrl+Z brings back the user's code. |
| `language` | `input.required<CodeLanguage>` | Language pack, loaded lazily. |
| `label` | `input.required<string>` | Accessible name, already translated. It is set as `aria-label` on the content element (and on the textarea), because a `<label>` cannot name a contenteditable. |
| `describedBy` | `input<string \| null>` | Extra ids (page hints, size alerts), joined with the editor's own hint id. |
| `readonly` | `input<boolean>` (false) | `EditorState.readOnly` plus `aria-readonly`. The replace part of find is hidden. |
| `lineNumbers` | `input<boolean>` (true) | Line-number gutter, which is `aria-hidden`. |
| `minLines` | `input<number>` (8) | Minimum height. The editor grows to a maximum of 60vh, then scrolls inside. |
| `runShortcut` | `input<boolean>` (false) | When true, Ctrl/Cmd+Enter emits `run`, in the editor and in the textarea. It is bound with `Prec.highest`, because CodeMirror's default keymap uses Mod-Enter for "insert blank line". |
| `run` | `output<void>` | Ctrl/Cmd+Enter was pressed. Focus stays in the editor, matching today's rule. |
| `mode` | `output<'loading' \| 'editor' \| 'plain' \| 'failed'>` | For tests and for pages that care. |
| `focus()` | method | Focuses the editor, or the textarea in plain or failed mode. |

Wrap and plain mode are not inputs. They come from the shared `EditorPrefs` service, so the choice applies to every code editor in Morph. Wrap is off by default.

**Extensions used in the host:**

- `lineNumbers`, `highlightActiveLine` and `highlightActiveLineGutter`, `drawSelection`, `history`, `bracketMatching`, `indentOnInput`;
- `indentUnit` of 4 spaces for Python, 2 for SQL;
- `syntaxHighlighting(classHighlighter)`, `search({ top: true })` with `searchKeymap`, `keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab])`;
- the `phrases` map, `contentAttributes` (label, describedby, `translate="no"`, which CodeMirror also sets), and `EditorView.lineWrapping` in a `Compartment`, switched from `EditorPrefs.wrap`.

**Not used:** autocompletion, lint, folding, multiple cursors by mouse (the keyboard ones stay in the default keymap), the minimap.

**Keyboard.**

- Tab and Shift+Tab indent and outdent (`indentWithTab`). This reverses the earlier rule in the Python note ("Tab is not intercepted"), by the owner's decision.
- **Esc, then Tab within 2 seconds** moves focus out, and Esc then Shift+Tab moves back. This is built into `@codemirror/view` 6.44: Escape sets tab-focus mode for 2000 ms. **Ctrl+M** (Shift+Alt+M on a Mac) switches Tab to "move focus" until pressed again.
- Both are written in the hint and in the help panel. WCAG 2.1.2 allows a non-standard exit when the user is told about it. People who never want Tab captured can switch on "Plain text box".
- Undo is Ctrl/Cmd+Z; redo is Ctrl/Cmd+Shift+Z or Ctrl+Y. Find is Ctrl/Cmd+F inside the editor (outside it the browser's find works as usual). Go to line is Ctrl/Cmd+Alt+G.
- Esc inside the editor (the content or the find panel) does not reach Morph's own Esc handlers: the host stops the propagation of every Esc keydown that starts inside it, after CodeMirror has handled it (tab-focus mode, closing find). So Esc then Tab never ends the tour or closes the phone menu. A later tool with a fullscreen pane gets the same behaviour: Esc stays in the editor; leaving fullscreen needs its own key or button (JSON ticket).

**File drops are blocked** (owner's decision). CodeMirror's default drop handler reads dropped files with `FileReader.readAsText`, with no size or type check. The host adds a `drop` handler, at high precedence, that cancels drops carrying files; text drags still work. The plain textarea does not read files either (browsers do not insert dropped files into a textarea). Files go in through the tools' existing paths ("Add files", "Open with", the home page) and their limits.

**Mobile and touch.**

- iOS uses CodeMirror's contenteditable input. On Android Chrome, CodeMirror uses the `EditContext` API.
- 16 px font on coarse pointers, extending the global rule in `styles.scss` to `.cm-content`.
- Toolbar and search controls are at least 44 px.
- On phones the gutter is narrower (`min-width` of 2 digits).
- The editor scrolls inside its own box, so there is no page scroll at 320 px.
- Phones have no Tab key, so focus moves with the platform's own controls.
- Soft wrap stays off by default on phones too; the toggle is one tap away.

**Screen readers.**

- The content element has `role="textbox"`, `aria-multiline="true"`, the label and the description, all from CodeMirror plus our attributes.
- Gutters are `aria-hidden`.
- CodeMirror announces search results through its own polite live region.
- The run status stays in the pages' existing `role="status"` regions.
- The "Plain text box" switch gives a native textarea to anyone who prefers it.

**Offline.** No new asset group and no `ngsw-config.json` change. CodeMirror is bundled by the Angular build into hashed `/chunk-*.js` files, which the existing `app` prefetch group (`/*.js`) installs like every tool chunk. `scripts/offline.mjs --verify` already fails if any JS is not prefetched. Nothing is served from a CDN, there are no runtime fetches beyond our own chunks, and the CSP is unchanged.

**CSP.** It stays as `script-src 'self' 'wasm-unsafe-eval' <hashes>` and `style-src 'self' 'unsafe-inline'`.

- CodeMirror uses no `eval` or `new Function` (checked by grepping the installed packages).
- It injects its base theme with `style-mod` as a `<style>` element in the document head, and sets a few inline `style` attributes (8 places in `@codemirror/view`). `'unsafe-inline'` is already in `style-src` because Angular needs it.
- All of Morph's own editor styling is class-based (`.tok-*`, `.cm-*` in `code-tokens.scss`). There are no `EditorView.theme()` colour objects and no inline colours from our code.
- If `style-src` ever drops `'unsafe-inline'`, CodeMirror supports a nonce (`EditorView.cspNonce`), but its inline style attributes would still need `style-src-attr`. This is a note for the future, not a change now.

**Measured bundle sizes** (esbuild 0.28.2, minified ESM, code splitting; gzip level 9 per chunk; Angular's own chunking may differ by about ±10%):

| Chunk | Minified | Gzipped |
| --- | --- | --- |
| Editor core: view 173, state 46, language 25, common 21, highlight 7, style-mod/keyname/crelt/cluster 7 (all kB) | 281 kB | 91 kB |
| Commands + search + wrapper | 42 kB | 14 kB |
| `@lezer/lr` (shared by Lezer languages) | 27 kB | 9 kB |
| Autocomplete part pulled in by the language packs | 8 kB | 3 kB |
| Python pack (`lang-python` + `@lezer/python`) | 44 kB | 19 kB |
| SQL pack (`lang-sql`) | 31 kB | 13 kB |
| For later: JavaScript pack | 83 kB | 33 kB |
| For later: JSON pack | 2 kB | 1 kB |
| For later: C# (`legacy-modes/clike`; the file holds all C-like modes) | 22 kB | 8 kB |

What this means:

- Opening `/python` adds about 400 kB minified, 136 kB gzipped. Opening `/sqlite` adds about 388 kB, 130 kB gzipped. Both load in a lazy chunk only after the page appears (and not at all in plain mode).
- The Python page chunk itself is 33 kB today. The Pyodide runtime (13.6 MB) is unaffected.
- The service-worker install grows by about 431 kB minified (148 kB gzipped). The prefetched JS is about 8.7 MB today, so that is roughly 5%. The owner accepted this.
- The initial bundle does not change; the wrapper is tiny and is only in the two tool chunks.

**Theme colours.** Eight token variables per palette: `--code-keyword`, `--code-string`, `--code-number`, `--code-comment`, `--code-type`, `--code-function`, `--code-meta` (decorators, caret lines) and `--code-invalid` (= `--bad`). Plain text and operators use `--text`; the gutter uses `--muted`. Ratios are against `--surface` / `--surface-2` (editor background / active line). Every pair is at least 4.5:1.

| Theme | keyword | string | number | comment | type | function | meta | invalid | gutter |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Light | #9b2393 6.9/6.4 | #c41a16 6.0/5.6 | #1c00cf 10.8/10.1 | #5d6c79 5.4/5.0 | #0b4f79 8.7/8.1 | #326d74 5.9/5.5 | #643820 9.9/9.2 | #c62d3b 5.5/5.1 | #5f5f64 6.3/5.9 |
| Dark | #fc5fa3 5.9/4.8 | #fc6a5d 6.0/4.9 | #d0bf69 9.2/7.5 | #9a9aa1 6.1/5.0 | #5dd8ff 10.3/8.4 | #67b7a4 7.2/5.9 | #fd8f3f 7.4/6.1 | #ff6961 6.0/4.9 | #98989d 5.9/4.9 |
| Midnight | #c4a7ff 9.6/8.9 | #ffa198 10.0/9.3 | #f2cc60 12.6/11.7 | #9490b8 6.5/6.0 | #7cc7ff 10.7/9.9 | #7ee0c0 12.4/11.5 | #ffb86b 11.5/10.6 | #ff6961 6.9/6.4 | #9490b8 6.5/6.0 |
| Forest | #ff9ec4 8.8/7.5 | #f2c46b 10.3/8.8 | #b8a6ff 8.0/6.8 | #8fa89a 6.6/5.6 | #7fd4ff 10.2/8.7 | #5fd19a 8.9/7.6 | #ffb38a 9.7/8.3 | #ff6961 6.0/5.1 | #8fa89a 6.6/5.6 |
| Paper | #8a2c6b 7.3/6.7 | #9a3412 6.7/6.2 | #2f4ea0 7.1/6.6 | #605239 7.0/6.5 | #1f5f74 6.6/6.1 | #2f6b2f 5.9/5.5 | #7a5200 6.4/5.9 | #b3261e 6.0/5.6 | #605239 7.0/6.5 |

Plain text is 16.8 (Light), 15.6 (Dark), 17.4 (Midnight), 14.8 (Forest) and 11.6 (Paper) against `--surface`.

Other colours:

- Selection uses `--accent-bg` with `--text`. Bracket match is an outline in `--focus` plus a bold weight, so it is not colour alone. Search matches use `--warn-bg` with an outline.
- The ui-reviewer measures these in the browser; they are not computed here.
- With `forced-colors: active`, token colours are dropped (`forced-color-adjust: auto`) and the border follows `ButtonText`, as the global rule already does for textarea.

## Preference: `morph.editor`

Approved by the owner. It is the only new stored value, and it holds no content.

- **Shape.** A JSON string in `localStorage` under `morph.editor`: `{"wrap":false,"plain":false}`. Exactly these two keys, both booleans. Defaults are `wrap: false` and `plain: false`.
- **When it is written.** Only when the visitor presses "Wrap lines" or "Plain text box". The whole object is written each time. Nothing is written on page load, and the key is never created for visitors who do not touch the toggles. Code, language, sizes and timestamps are never part of it.
- **Reading and validation** (`parseEditorPrefs(raw: string | null)`, pure):
  - `null`, more than 64 characters, invalid JSON, a non-object, an array, any key other than `wrap` and `plain`, or a non-boolean value all mean defaults;
  - a missing key takes its default;
  - reading never throws (a `localStorage` that throws, for example when storage is blocked, also means defaults, and the toggles then work for this page view only).
- **Scope.** One setting for all code editors in Morph. Changing it in one editor updates any other editor on the page (the service holds signals). Other tabs pick it up on their next load; there is no `storage` event sync.
- **Settings backup.** `'morph.editor'` is added to `BACKUP_KEYS` in `core/settings/settings-backup.ts`. The `valid()` switch gets `case 'morph.editor': return parseEditorPrefs(v) !== null` (strict form: valid only when the JSON has the exact shape, so a backup cannot inject other data). On restore the value is normalised to `JSON.stringify({ wrap, plain })` before it is written, like `morph.shortcuts`. The existing `MAX_VALUE` cap also applies.
- **Privacy page.** A new entry in `STATS_FIELDS` (the "what is kept" list) in `pages/privacy/privacy-page.ts`: name "Code editor choice", text "If you turn on line wrapping or the plain text box in a code editor, that choice is kept in this browser only (key morph.editor). Your code is never saved, and the choice is never sent to us." In all 8 languages.
- **Stats.** Toggling is not recorded.

## Which tools adopt it

| Tool | In this ticket? | Why |
| --- | --- | --- |
| Python sandbox: code editor | Yes | The main user. `language="python"`, `runShortcut`, the existing 200 KB alert passed through `describedBy`. Stdin stays a plain textarea (it is data, not code). |
| Python sandbox: traceback in the output | Yes (owner's decision) | `app-code-view` with `language="python-traceback"`: a stream tokenizer of about 2 kB. It marks the "Traceback" header, `File "<main>", line N, in name` (file, line number, function), the `^^^^` caret lines and the final `ErrorType:` in `--code-invalid`. The text stays in the error colour today; the highlight adds structure, not meaning. Stdout and stderr stay plain, because they are arbitrary program text. In plain mode, or if loading fails, the traceback shows as today. |
| SQLite: SQL box | Yes | `language="sql"` (SQLite dialect from `@codemirror/lang-sql`), `runShortcut`. The `<label>` wrapper becomes a heading and `aria-labelledby`. The cell-edit and insert textareas stay plain (data, not code). The box is rebuilt when the visitor switches to the SQL tab, so undo history does not survive a tab switch; the text does (it lives in the page). Schema-aware autocompletion: not built. |
| JavaScript sandbox (#204), C# sandbox (#205) | In their tickets | Add the language loader and pack there, so no chunk is emitted (and prefetched) before a tool uses it. |
| JSON tool: input and formatted output | Later ticket | It fits, but the tool takes multi-megabyte input, has fullscreen panes (Esc conflict) and a tree view. It needs its own size limits for highlighting and its own UI review. Proposed as a Backlog ticket. |
| Text tools: regex | No | The pattern is a one-line field and CodeMirror has no regex grammar. `regex-explain` already covers explanation. The test text is not code. |
| Text tools: diff | No | Arbitrary text in two panes and a custom diff view; highlighting would not help. |

## Options considered

| Option | Licence | Size (Python page, min / gz) | CSP | Mobile | Screen reader | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| **A. CodeMirror 6** | MIT (all packages) | ~400 kB / ~136 kB, measured | No eval. Injected `<style>` and some style attributes, covered by the existing `'unsafe-inline'`; nonce supported. | Designed for touch; EditContext on Android | `role="textbox"`, live announcements, gutters hidden; good reputation, not verified here | **Chosen** (owner's decision). Every requested feature is built in (Esc-then-Tab included), it is modular so packs load per tool, and the same parsers drive the read-only view. |
| B. Textarea with a highlighted `<pre>` behind it (Prism or highlight.js tokens) | Prism MIT, highlight.js BSD-3-Clause | Prism core + Python + SQL 25 kB / 10 kB; highlight.js 31 kB / 12 kB, measured | No eval. Both normally return HTML strings, so we would render from their token streams to avoid `innerHTML`. | Native textarea, best IME and mobile behaviour | Native textarea, best | Smallest and most accessible. But no bracket matching, find, gutter or soft-wrap sync without custom code. Scroll and wrap alignment between the two layers is a known source of bugs. Tab and undo get worse once Tab is intercepted (the textarea's native undo breaks with programmatic edits). |
| C. Monaco (the VS Code editor) | MIT | Over 2 MB minified plus workers; estimated from the package, not measured | Needs blob workers; injects styles | Not supported on mobile by its authors | Good on desktop | Rejected: size, mobile, and its worker and loader model. |
| D. Ace | BSD-3-Clause | About 350 to 450 kB minified with modes; estimate, not measured | Its workers are optional; injects styles | Usable | Weaker than CodeMirror | Rejected: older architecture, theming by injected CSS strings, no advantage over A. |
| E. Keep the textarea; highlight only read-only output | n/a | 0 | n/a | Native | Native | Does not meet the ticket. Remains as the fallback and the "Plain text box" mode inside A. |

For read-only output alone (the traceback), Prism or highlight.js would be smaller than CodeMirror. But on the Python page the CodeMirror chunks are already loaded for the editor, so `app-code-view` costs about 2 kB more and adds no second highlighting library.

## Privacy and safety

- **Content.** The code and the SQL stay in the page's signals, as today. The component writes no code to storage, and CodeMirror has no `localStorage`, `sessionStorage`, `indexedDB`, `fetch`, `XMLHttpRequest`, `eval` or `new Function` in its shipped files (grepped). Copy and paste use the browser's native clipboard events; no clipboard permission is requested.
- **Stored preference.** `morph.editor`, two booleans, described above. It is listed on the privacy page and is part of the settings backup, validated.
- **Stats.** No change, confirmed: there are no new events, converters or error kinds. Editor load failures and toggles are not recorded. The Python and SQLite events keep their shape (tool, converter, ext, size, status).
- **Server, IP, extension.** No change. No extension permissions change. No message or protocol changes (`extension/protocol.md` untouched).
- **Rendering.** The editor and `app-code-view` render text as DOM text nodes; nothing goes through `innerHTML` or `bypassSecurityTrust*`. File drops into the editor are blocked.
- **Self-hosting.** Everything comes from npm into our own bundle, served from our origin, with no new CSP origin. Angular collects the MIT notices into `3rdpartylicenses.txt`, which is outside the served folder; since #245 `npm run build` writes them to `/licences/third-party.txt`, linked from `/licences` (corrected, see `2026-12-23-third-party-licences.md`). A README line lists the packages and licences.
- **CLAUDE.md hard rules.** Files and content stay on the device: kept. Stats allowlist: unchanged. Self-hosting, no CDN, no new CSP origin: kept. Extension permissions: unchanged. HIG (system font, 44 px, visible focus, theme variables, five themes): covered above. No rule needs changing.

## Contracts

No contract between components changes. The component API is internal to `web/`. Pages that do not use it keep their textareas. The Python page's `code` signal and the `.py` handoff (`file-handoff.ts`) stay the same; only the template changes.

The settings backup format gains one optional key, `morph.editor`. Older Morph builds restoring a newer backup ignore keys outside their `BACKUP_KEYS` list. Newer builds restoring an older backup simply find no `morph.editor`. No version bump is needed.

## Languages and docs to update

- **New keys in all 8 languages** (`core/i18n/lang/<code>/`; a new `code-editor.ts` file per language):
  - the toolbar ("Wrap lines", "Find", "Plain text box");
  - the hints (Ctrl and Cmd variants, with and without "runs", and the plain-mode hint);
  - the load-failure note;
  - the CodeMirror phrases listed above.
- **Privacy:** the new "Code editor choice" entry (in `privacy.ts` per language), and one sentence that the code editor never saves code.
- **Changed keys:** the Python hint "Press Ctrl+Enter … Tab moves to the next control; it does not insert a tab." is replaced. The SQLite controls row now says only "Several statements run one after another." (renamed key, all languages); the run shortcut, Tab and Find are in the shared editor hint. The shortcuts page row for Esc in the editor reads "Close find, or let the next Tab or Shift+Tab leave the code editor".
- **Help:** `core/help/help-data.ts` Python step 2 and SQLite step 2 mention Tab and Esc then Tab. The shortcuts or help panel lists the editor keys (read-only; they are not configurable through `morph.shortcuts`).
- **Docs:**
  - `README.md`: Python and SQLite rows, the dependency paragraph, and the `morph.editor` key wherever stored keys are listed;
  - `2026-12-21-python-sandbox.md`: editor bullet, the Tab rule, remove "a code editor with highlighting" from "Not done";
  - `2026-12-21-sqlite-tool.md`: SQL box;
  - this note: set to "implemented" with the verified and not-verified results.
- **No change:** SEO files, store text, `extension/README.md`.

## Testing plan

**Unit (Vitest, pure):**

- `code-keys.spec.ts`: hint text per platform, per options and in plain mode.
- `code-phrases.spec.ts`: every CodeMirror phrase has a key and the key exists in all 8 dictionaries.
- `editor-prefs.spec.ts`:
  - defaults for `null`, `""`, invalid JSON, `[]`, `"true"`, `{"wrap":"yes"}`, `{"wrap":true,"x":1}`, and a string over 64 characters;
  - a missing key takes its default;
  - round trip of all four combinations;
  - a throwing storage gives defaults.
- `settings-backup.spec.ts`: `morph.editor` is in `BACKUP_KEYS`; valid values are restored and normalised; invalid ones are skipped.
- `privacy-page.spec.ts`: the entry names `morph.editor`.
- The traceback tokenizer on real trimmed tracebacks (syntax error with caret, nested calls, `SystemExit`).
- `code-languages.spec.ts`: each loader resolves to an extension.
- A lockfile spec: exactly one `@codemirror/state` and one `@codemirror/view` in `package-lock.json`, and versions pinned exactly.

**Component (TestBed with jsdom):**

- **Defer states:** use `fixture.getDeferBlocks()` and render the placeholder, complete and error states. Placeholder and error show the textarea with the same value. Error shows the note and hides the plain toggle. Ctrl/Cmd+Enter emits `run` in every state.
- **Plain mode:** the textarea is shown, the host is never created (no CodeMirror chunk requested), Tab is not intercepted, and switching back restores the editor with the same value.
- **Value sync:** two-way binding, an outside value change replaces the document, Ctrl+Z restores the previous text, and no loop on equal values.
- **Read-only:** `aria-readonly`, typing does nothing.
- **Wrap:** the toggle switches `aria-pressed` and the wrapping class, and writes `morph.editor`. A second editor on the page follows.
- **Accessibility attributes:** label and `aria-describedby` reach the content element and the textarea; the hint id is present.
- **No code storage:** spy on `Storage.prototype.setItem`, `indexedDB.open` and `caches.open` while typing 10,000 characters. None is called. `setItem` is called only with `morph.editor`, only on a toggle press, and with a value that has exactly the two boolean keys.
- **File drop:** dropping a `File` inserts nothing.
- **app-code-view:** spans by class, plain above 20,000 characters, no `innerHTML` (the DOM holds text nodes only).
- **Existing specs:** page specs (`python-i18n.spec.ts` and others) still pass; the key, SEO and help parity specs pass.

**Build checks:**

- `npm run build` stays green, which includes `offline.mjs --verify`, so the CodeMirror chunks must be prefetched;
- the initial budget is unchanged (compare the initial bundle size before and after);
- `npm run check:assets` passes;
- chunk sizes are recorded in the PR.

**Playwright** (tester, production build served with the production CSP; Chrome; `morph.tour=done` set):

1. **Python, keyboard only.** Tab into the editor; type `def f():` then Enter, and the next line is indented 4 spaces; Tab indents a selection, Shift+Tab outdents; Ctrl+Enter runs and focus stays in the editor; Esc then Tab reaches Run; Esc then Shift+Tab goes back; Ctrl+M then Tab leaves; Ctrl+F opens find, a search finds the match, Esc closes find and focus returns; Ctrl+Z and Ctrl+Shift+Z work.
2. **Python examples and handoff.** Choosing an example replaces the code (with the existing confirm); a `.py` handoff fills the editor; a syntax error shows the highlighted traceback.
3. **SQLite.** Open a database, switch to SQL, type a query; Ctrl/Cmd+Enter runs it and the result appears; switching tabs and back keeps the text.
4. **Preferences.** Turn on wrap and reload: wrap is still on, and `morph.editor` is `{"wrap":true,"plain":false}`. Turn on "Plain text box": a textarea appears, Tab moves focus, Ctrl+Enter runs; reload and it is still plain, and no CodeMirror chunk is requested. Settings backup and restore carry the key. A hand-written invalid value gives defaults with no error.
5. **Fallback.** Block the editor chunk with route interception: the textarea and the note are shown, Run works and Tab moves focus.
6. **CSP and network.** No CSP violation or console error on either page; the network log shows only same-origin `.js` requests; after typing, `localStorage` has no new keys apart from `morph.editor`, and only after a toggle.
7. **Offline.** Load once, go offline, reload `/python` and `/sqlite`, and the editor works.
8. **Mobile.** Emulate an iPhone at 390×844 and an Android phone at 360 wide, with touch. Tap to focus, type, use Find, Wrap and Plain (targets at least 44 px, measured); no page scroll at 320 px; font is 16 px on `.cm-content`.
9. **Paste.** Paste 200 KB of Python; scrolling and typing stay smooth (record frame times).

**Accessibility:**

- axe-core in Playwright, served from `node_modules` and injected in the test only, on both pages in all five themes, in editor mode and in plain mode;
- measured contrast of tokens, selection, match and bracket highlight in all five themes;
- forced-colors emulation;
- a 3 px focus ring visible on the editor box (`.cm-focused` gets the outline).

**ui-reviewer:** the full matrix from the `ux-ui-review` skill (1280, 768, 390, 320; five themes; German and Ukrainian). The screenshots stand in for a mockup.

**security-reviewer:** new dependencies (licences, `npm audit --omit=dev`), injected styles and CSP, file drop handling, no code storage, the `morph.editor` validation in the backup restore, no `innerHTML`.

## Build split for the lead

One worktree and branch: `feat/code-editor` at `~/projects/morph-code-editor`, created from `origin/main` as `CLAUDE.md` describes.

1. **web-developer, task 1 (core):**
   - add the pinned packages;
   - add `core/code-editor/`: wrapper with `@defer`, host, languages `python`, `sql` and `python-traceback`, read-only view, phrases, keys;
   - add `editor-prefs.ts` (parse, serialise, service) and wire `morph.editor` into `BACKUP_KEYS` and `valid()` with normalisation;
   - add `code-tokens.scss` and the 40 token variables in `styles.scss`, and extend the 16 px coarse-pointer rule;
   - block file drops;
   - write the unit, component, backup and lockfile specs;
   - record chunk sizes from `npm run build`;
   - English keys only.
2. **web-developer, task 2 (adoption), after task 1:**
   - Python page: editor, traceback view, new hint, focus rules kept;
   - SQLite SQL box (heading and `aria-labelledby`);
   - help data;
   - the privacy page entry (English);
   - update the Python, SQLite and privacy page specs.
3. **i18n-docs, after task 2:**
   - all 8 languages for the new and changed keys, the CodeMirror phrases and the privacy entry (German "Sie");
   - README;
   - the two design notes;
   - this note's final status with the verified and not-verified results.
4. **Reviews, in parallel after task 3:**
   - code-reviewer;
   - tester (the Playwright list above);
   - security-reviewer (required: new dependencies, injected styles, file handling, storage and backup validation);
   - ui-reviewer (required: users see the change).

   Fix every must-fix, then wait for CI to be green. Merge only after the owner says "merge" (release-ops).

Proposed new Backlog tickets (the owner moves them): "JSON tool: use the code editor for input and output", and, optionally, "SQLite: schema-aware autocompletion".

## Risks

- **Screen reader and IME behaviour.** A contenteditable editor is less predictable than a textarea, especially VoiceOver on iOS and Android IMEs (EditContext is still fairly new). Mitigation: the remembered "Plain text box" switch and the automatic fallback.
- **Tab trap perception.** People used to today's Python page, where Tab leaves, may feel stuck. Mitigation: the hint, the help text, Esc then Tab, Ctrl+M and plain mode.
- **Duplicate `@codemirror/state`** after a future partial upgrade breaks the editor at run time. Mitigation: exact pins plus the lockfile spec; upgrade the CodeMirror packages together.
- **Install size.** All emitted chunks are prefetched, so every visitor downloads about 148 kB more on install, even without using the code tools. Accepted by the owner.
- **A swap flash** when the placeholder textarea is replaced by the editor. Mitigation: same box metrics, transfer of value, selection and focus; tested in Playwright.
- **CSP hardening later.** CodeMirror needs inline style attributes, so `style-src-attr 'unsafe-inline'` would have to stay if `style-src` is ever tightened.
- **Large SQL** (up to 1,000,000 characters). CodeMirror renders only the visible lines and parses within a time budget. `doc.toString()` runs on each change to update the model (about 1 ms at 1 MB, an estimate). Measure in Playwright; debounce the model update if needed.

## Decisions (resolved by the owner on 2026-12-22)

1. **Tab indents** in the code editors. Exit is Esc then Tab, or Ctrl+M, documented in the hint and the help. This replaces the "Tab is not intercepted" rule of the Python note.
2. **Library:** CodeMirror 6.
3. **Install size:** about 148 kB gzipped more in every service-worker install is accepted.
4. **Preferences:** a "Plain text box" switch and the wrap setting are remembered in `morph.editor` (content-free, validated, on the privacy page, in the settings backup).
5. **File drops** onto the editor are blocked.
6. **The Python traceback is highlighted** (stdout and stderr stay plain).
7. **Soft wrap is off by default** everywhere.
8. **No mockup.** The ui-reviewer's screenshots of the built version are the visual check.

## Not built

- Autocompletion (including SQL schema names).
- Linting or error squiggles, code folding, a minimap.
- Formatting on save.
- A language pack for JSON (in the JSON ticket). JavaScript came with #204, C# with #205.
- Highlighting of stdout and stderr.
- Saving snippets; persistence of any code.
- A custom search panel (the built-in one is restyled).
- Configurable editor keys.
- Syncing `morph.editor` between open tabs.

## Not verified

- Real screen reader output (NVDA, JAWS, VoiceOver, TalkBack): planned only as DOM and axe checks.
- Real iOS and Android devices: emulation only. Android EditContext input with a real IME is not tested.
- Safari and Firefox (the tester uses Chrome).
- Angular's final chunking and sizes: measured with plain esbuild, so expect about ±10%.
- The rendered colours of selection, search match and bracket match: only token text colours were computed here.
- Monaco and Ace sizes: estimates, not measured.
- That `style-mod`'s injected `<style>` and CodeMirror's inline style attributes raise no CSP report under the production headers. Expected, because `'unsafe-inline'` is in `style-src`, but to be confirmed by the tester.

## Implementation notes

Tasks 1 and 2 of the build split, on `feat/code-editor`. Where the build differs from the text above:

- **Highlighter.** A small `codeHighlighter` (`tagHighlighter` in `code-highlight.ts`) maps the syntax tags straight to the eight token classes (`tok-keyword`, `tok-string`, `tok-number`, `tok-comment`, `tok-type`, `tok-function`, `tok-meta`, `tok-invalid`) instead of `classHighlighter`, which has no class for function calls. Editor and `app-code-view` use the same one.
- **Styles.** `code-tokens.scss` (global, from `styles.scss`) holds only the `.tok-*` colours. The CodeMirror overrides (`.morph-code .cm-*`) are in `code-editor-host.scss` with `ViewEncapsulation.None`, so they load with the lazy editor chunk instead of the initial stylesheet (initial CSS grows by 1.5 kB raw, 0.26 kB gzipped, for the 40 token variables). Colour overrides that must beat CodeMirror's injected base theme use `!important`. The focused selection is `color-mix(in srgb, var(--focus) 24%, var(--surface))`, because `--accent-bg` alone is almost invisible on Light; unfocused it is `--accent-bg`.
- **Preference.** `editor-prefs.ts` is pure (`parseEditorPrefs(raw, strict)` returns null for anything invalid; `strict` needs both keys and is used by the settings backup; `readEditorPrefs` gives the defaults; `serializeEditorPrefs`). The service is `editor-prefs.service.ts`.
- **`app-code-view`** renders only the spans; its host element is inline and sits inside the page's own `<pre>` (the Python output log). Text only, no `innerHTML`; plain above 20,000 characters or when loading fails.
- **States.** While loading, the hint already says "Tab moves to the next control", because the placeholder textarea does not take Tab; it switches to the editor hint when the editor is ready. If CodeMirror throws while starting, the wrapper shows the same fallback as a missing chunk.
- **Keys.** Ctrl+Enter also runs on a Mac (Cmd+Enter and Ctrl+Enter), as the pages did before. Outside value changes (an example, a handoff) are isolated in the undo history, so Ctrl+Z right after choosing an example brings back the code even if it was just typed.
- **Shortcuts page.** A read-only group "Code editor (Python, JavaScript, C# and SQLite)" (JavaScript added with #204, C# with #205) comes from `EDITOR_KEYS` in `code-keys.ts`; rows can carry `macKeys` (Ctrl+M is ⇧⌥M, Tab and Shift+Tab are ⇥ and ⇧⇥ on a Mac). At 400 px and below every row puts the keys above the text.
- **Swap.** If focus really moved elsewhere before the editor loaded (the textarea stays in the page), the editor does not take focus. If the whole editor is destroyed while its focused textarea goes away, the pending hand-over does nothing (a `DestroyRef` guard). Chrome fires `blur` on the focused placeholder textarea while Angular removes it (still connected). The wrapper ignores that blur (it checks in a microtask whether the element is still in the page) and, when the focused textarea was removed, runs change detection at once so the editor is created and focused, or the fallback textarea focused, in the same task. Without that, focus moved a frame later and a keystroke in between went to the page body. The selection is handed over too. The placeholder textarea and the editor have the same height (lines + 12 px padding + 1 px border), so nothing moves.
- **Toolbar.** Find is present while the editor loads, with `aria-disabled="true"` (it does nothing then), so the toolbar does not shift. Below 560 px the buttons share each row. On touch screens (`hover: none` and `pointer: coarse`) the hint is short: "Tab indents. To leave the editor, press Esc, then Tab.", because a tablet may have a keyboard and the editor still takes Tab there (WCAG 2.1.2); the Ctrl/Cmd+Enter and Find parts are left out (the toolbar has Find, the page has Run). It stays in `aria-describedby`. A plain or read-only box on touch has no hint, since Tab is not taken.
- **Find panel.** Ctrl/Cmd+Enter runs also from inside the find panel (`scope: 'editor search-panel'`). Below 600 px the panel is compact: the field, next and previous as 44 px arrow buttons (they keep their translated text as their name; a plain `content: '↓'` comes before `content: '↓' / ''` for Safari before 17.4), "all", the options in two columns, replace below; close stays at the top right; the panel is capped at 24vh (40% of the 60vh editor) and scrolls. Field placeholders use `--muted` (at least 4.5:1 in all themes).
- **Traceback colours.** In the highlighted traceback the frames use the text colour, file names (`tok-string`) the type colour and the whole final error line (`tok-invalid`) the error colour, so the three differ in every theme. Plain mode keeps the whole traceback in the error colour.
- **Marker pattern.** `/^\s+[\^~][\^~ ]*$/`, linear on long lines (the first version, `[\^~]+[\^~ ]*`, backtracked quadratically).
- **Dependencies.** One transitive package not listed above: `@codemirror/streamparser` 6.0.0 (MIT, types for stream parsers, required by `@codemirror/language` 6.13).
- **Translations.** `keys.spec.ts` walks `core/`, so the new texts needed all eight languages at once; they were added in `core/i18n/lang/<code>/code-editor.ts` (and `privacy.ts`, `tools/python.ts`, `tools/sqlite.ts`). Machine-assisted, German with "Sie"; the i18n step should review them.

**Measured sizes** (`npm run build`, Angular 22 / esbuild; minified, then gzip -9 per chunk):

| Chunk | Minified | Gzipped |
| --- | --- | --- |
| Wrapper (`app-code-editor`, `app-code-view`), shared by both pages | 8.2 kB | 3.1 kB |
| CodeMirror view, state, language | 269.3 kB | 87.4 kB |
| `@lezer/highlight`, `@lezer/common`, highlighter, language loader | 30.1 kB | 10.5 kB |
| Host, commands, search | 51.7 kB | 16.6 kB |
| `@lezer/lr` and the autocomplete part | 35.0 kB | 12.2 kB |
| Python pack | 45.0 kB | 18.6 kB |
| SQL pack | 32.4 kB | 12.9 kB |
| Traceback tokenizer + stream language | 2.7 kB | 1.4 kB |

- Opening `/python` loads about 434 kB minified (147 kB gzipped) of editor chunks after the page appears; `/sqlite` about 419 kB (140 kB).
- The service-worker prefetch grows by 466 kB minified, 156 kB gzipped (the note estimated 148 kB). All JavaScript: 8.73 MB before, 9.24 MB after (this includes the larger language dictionaries).
- The main bundle grows by 7.4 kB minified (1.9 kB gzipped): Angular's `@defer` runtime, which the first `@defer` block in the app pulls into the core chunk (checked by building without the two pages using the editor: main stays at 465.9 kB). The wrapper itself is not in main.
- Paste of 199 KB of Python: 54 ms; typing in it about 9 ms per key including the test driver; scrolling frames median 16.7 ms, worst 33 ms (headless Chrome).

**Verified** (Playwright, headless Chrome, production build served with the production headers and CSP; and the keyboard flow again on `ng serve`): Tab into the editor, Enter after `def` indents 4 spaces, Tab and Shift+Tab indent and outdent a selection, Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y; Ctrl+Enter runs with focus kept and no blank line inserted; Esc then Tab reaches Run, Esc then Shift+Tab reaches the toolbar, Tab without Esc indents; Ctrl+M then Tab leaves; Ctrl+F and the Find button open find with focus in the field, a search finds the match, Esc closes it and focus returns; an example replaces the code after the confirm and Ctrl+Z brings it back; a syntax error shows the highlighted traceback; SQLite SQL highlighted, Ctrl+Enter runs with focus kept, the text survives a tab switch; wrap and plain survive a reload and write exactly `morph.editor`; plain mode requests no CodeMirror chunk, Tab moves focus, Ctrl+Enter runs; an invalid hand-written value gives the defaults; with the editor chunk blocked the textarea and note appear, the plain toggle is hidden, Tab moves and Ctrl+Enter runs; offline reload of `/python` and `/sqlite` with the editor working and a query running; iPhone 390x844 and Android 360 wide with touch: 16 px text, toolbar and find targets 44 px tall (checkboxes through their 44 px labels), no sideways scroll, also at 320 with find open; token, gutter and caret contrast measured at least 4.5:1 on `--surface` and `--surface-2` in all five themes; a 3 px focus ring on the editor; no CSP violation, no console error and only same-origin requests on the production build.

**Verified after the review round** (same setup): typing a key every 40 ms across the swap with the editor chunk delayed 2.5 s loses no keystroke and keeps focus, with the editor and with the chunk failing (10 of 10 runs); a 5 to 9 selection survives the swap; equal heights at 1280 and 390, hint and toolbar do not move; Esc in the content and in find never reaches `document`; Ctrl+Enter in the find field runs; find panel at 390 and 320 in English, German and Ukrainian within 24vh, close at the top right, 44 px targets, no sideways scroll; placeholder contrast in five themes; SQLite at 390 and 320 in English, German and Ukrainian (toolbar, no overflow) and token contrast in five themes in English and French; traceback colours distinct and at least 4.5:1 in five themes; nothing animates with reduced motion; the shortcuts page at 320 stacks every row.

**Not verified** in this step: axe-core, forced-colors emulation, the full ui-review matrix (left to the reviewers); real screen readers and devices; Safari and Firefox; the settings backup round trip through the UI (covered by unit specs only).

