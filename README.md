<p align="center"><img src="web/public/icons/icon.svg" alt="Morph logo" width="96" height="96"></p>

# Morph

**Live site: <https://morph.alexfix.dev>**

A browser toolbox. Convert, edit and inspect files **on your own device**: nothing you open is uploaded. Morph is a PWA (installable, works offline) and only sends anonymous usage statistics, which users can switch off.

## Tools

One lazy-loaded page per tool, all processed on the device. The list below mirrors `web/src/app/core/tools/tool-registry.ts` (the source of truth; update both when adding a tool).


Tools are grouped by what you want to do: **Convert**, **Edit**, **Inspect**, **Generate**, **Secure** (see `GROUPS` in `core/tools/tool-registry.ts`).

| Tool | What it does |
| --- | --- |
| JSON formatter (`/json`) | Pretty-print or minify JSON and catch syntax errors as you type. The output can be shown as text or as a tree whose objects and arrays fold and unfold (Expand all / Collapse all, which keeps the top level open; up to 2 million characters, 1000 rows at a time, 200 levels deep; the model is `tools/json/json-tree.ts`). |
| CSV viewer and editor (`/csv`) | Open a large CSV as a sortable, searchable table, then edit cells, rows and columns and download it. |
| Image converter (`/image`) | Convert between PNG, JPEG and WebP, right in your browser. |
| PDF tools (`/pdf`) | Merge, split and reorder PDFs, arrange pages visually (page previews you can drag, rotate and delete, up to 200 pages; plan in `tools/pdf/page-plan.ts`), compress (re-encodes the large JPEG pictures at a smaller size and quality in three levels, repacks the file and shows the size before and after; only RGB photos of 20 KB or more are re-encoded, gray, masked and CMYK pictures are left alone, and a file that would not get smaller is returned unchanged; text and vector content are untouched; logic in `tools/pdf/pdf-compress.ts`, browser encoder in `jpeg-recode.ts`), sign (draw, type or upload a signature, see the page, drag and resize the signature on it, copy it to every page; the placement maths for rotated and cropped pages is in `tools/pdf/sign-geometry.ts`, the maker in `signature-pad.ts`, the placing view in `sign-panel.ts`; the signature is a picture on the page, not a cryptographic digital signature), redact (draw black boxes on pages; each marked page is re-drawn as a picture at about 144 dpi with the boxes burned into the pixels, and the result is a new file, so the covered text, the page's hidden text layer and the old document properties do not come along; unmarked pages are copied untouched; render in `pdf-reader.ts` `renderRedacted`, assembly in the `redact` op of `pdf-ops.ts`; marked pages stop being searchable, and links, annotations, form fields and bookmarks are not kept in the file), or extract the text and save pages as PNG or JPEG images. All in your browser., and scan pages to text (OCR, in the Text & images mode: the page is drawn at about 216 dpi and read by tesseract.js in its own worker, one language at a time, results shown, copied or saved as .txt, or as a searchable PDF; see "OCR for scanned PDFs" below). |
| SVG optimizer (`/svg`) | Make an SVG file smaller by removing editor data, comments and extra digits, and compare it with the original. |
| Batch image converter (`/batch`) | Convert and shrink many images at once, then download them together as one ZIP file. |
| Archives (`/archive`) | Open a ZIP, TAR, TAR.GZ/TGZ or GZ file (up to 256 MB, 1000 entries), list its entries (cleaned name, size, type) and download one file or everything as a ZIP, or pack dropped files into a ZIP or TAR.GZ. Built-in `DecompressionStream`/`CompressionStream` plus hand-written ZIP and tar readers and writers in a worker (no library); limits and threat model in `docs/design/2026-12-21-archive-tool.md`. ZIP64 and password-protected entries are refused with a clear message; links are listed, never unpacked. The ZIP writer and CRC-32 live in `core/files/zip.ts`, shared with Batch and PDF. |
| Markdown editor (`/markdown`) | Write Markdown with a live preview and a toolbar (bold, lists, tasks, tables, code), copy or download as .md or sanitized HTML, and convert HTML (or a pasted web page) back to Markdown. |
| Text to PDF (`/topdf`) | Turn Markdown or plain text into a clean PDF, with page size, font and page numbers. |
| Image editor (`/imgedit`) | Crop, rotate and flip an image, make a favicon and app-icon pack, or compare two images. |
| Image toolkit (`/photo`) | Resize and compress photos, see and remove hidden location, camera and author data (EXIF, plus XMP and IPTC details such as creator, title, keywords and place names; JPEG only), combine images into a PDF, or read the text of a PNG, JPEG or WebP image ("Image to text (OCR)" tab: drop, pick or paste, language picker, copy or save as .txt; same engine as the PDF tool, see "OCR for scanned PDFs" below; logic in `tools/photo/ocr-image.ts`, run in `ocr-image-run.ts`; images up to 25 MB). |
| Document converters (`/docs`) | Turn Word files and Markdown into clean HTML, and convert between CSV and JSON. |
| Video converter (`/video`) | Change the format or size of a video with ffmpeg. |
| Audio converter (`/audio`) | Convert audio to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video. Trim by dragging handles on a waveform (drawn on this device; skipped for files over about 150 MB or 2 h) or by typing times, play the selection first, and optionally cut without re-encoding (the original format and quality are kept, cuts land on frame boundaries). A second mode, **Transcribe**, turns speech into text on this device (Whisper, see [Speech models](#speech-models)): choose the model, the spoken language (or auto-detect) and transcribe or translate to English; the chosen part is transcribed in 30 s windows with live progress and Cancel, and the result is copied or saved as .txt, .srt or .vtt. |
| Crypto helpers (`/crypto`) | Check a download against its checksum, encrypt text with a password, and read a certificate, a certificate request (CSR: subject, key, signature, requested names) or a public key, and make 2FA one-time codes (TOTP, RFC 6238: Base32 secret or otpauth:// link, SHA-1/256/512, 6-8 digits, 15-120 s, time offset to test clock drift; the secret is never stored or sent). |
| Hash, Base64 & JWT (`/hash`) | SHA hashes of text or files, Base64 and URL encoding, and a JWT decoder to read a token you already have. |
| QR code (`/qr`) | Turn text or a link into a QR code you can save as PNG or SVG. |
| UUID & ULID (`/ids`) | Generate UUID v4 and v7 or ULID identifiers, one or a thousand at a time. |
| Time & cron (`/time`) | Convert Unix timestamps and dates, see a time in many time zones, and read what a cron expression means and when it runs next in any time zone. |
| Color (`/color`) | Convert HEX, RGB, HSL and OKLCH, check text contrast against WCAG (with the closest text or background colors that pass AA and AAA, changing only lightness so the hue stays), and pull the main colors out of an image. |
| JWT, cron & mock data (`/gen`) | Build a new signed test JWT, put together a cron schedule with plain choices, and make fake rows as JSON, CSV or SQL. |
| Formatters & JSON diff (`/format`) | Compare two JSON documents, and tidy up SQL, HTML and CSS. |
| Data converter (`/data`) | Convert between JSON, YAML, TOML, XML and CSV (any to any) with options: indent, number detection, CSV header and delimiter, XML root and attributes. Pasted text is checked for its format, and the result can be copied or saved. |
| Base64 image (`/datauri`) | Turn an image (up to 5 MB, PNG/JPEG/WebP/GIF/BMP/ICO/AVIF/SVG; choose, drop or paste) into a data URI with HTML `<img>`, CSS and Base64-only forms (shorter text form for SVG), or paste a data URI, CSS/HTML snippet or bare Base64 to see the picture, its size and type, and save it. The real type comes from the bytes, not the text. Logic in `tools/datauri/datauri.ts`. |
| OpenAPI viewer (`/openapi`) | Paste or open an OpenAPI 3.x / Swagger 2.0 document (JSON up to 5 MB, YAML up to 5 MB) and browse its endpoints (grouped by tag, search and method filter), parameters, request and response bodies with schema trees (nodes with children fold and unfold) and generated examples, schemas, and a curl example per endpoint. Only `#/...` references are followed (loops and depth are cut); nothing is fetched. Logic in `tools/openapi/openapi.ts`. |
| curl converter (`/curl`) | Paste a curl command (quotes, `-H`, `-d`, `--json`, `-u`, `-F`, `-G`, `-L`, `-k`, `$'..'`) and get the same request as fetch, axios, Python requests, HTTPie or Go, or build a request from fields and get code or a curl command. Only writes text; never sends a request. Parser and generators are pure code in `tools/curl/curl-convert.ts`. |
| JSON query (`/query`) | Try JSONPath (RFC 9535, in the page) and jq (jq 1.8 as WebAssembly in a worker, stopped after 4 s) on your JSON, with examples, option flags (compact, raw strings, sorted keys, slurp) and the paths of every match. The jq engine (about 1 MB, `jq/<version>/jq.wasm`) loads on first use and is cached by the service worker. |
| YAML ⇄ JSON (`/yaml`) | Convert YAML to JSON and back, with clear errors that point to the line. |
| Encode & decode (`/encode`) | URL, HTML entity, Unicode escape and hex encoding and decoding. |
| JSON to types (`/types`) | Generate TypeScript, C#, Go, Python, Java, Kotlin, Rust or JSON Schema types from a sample of JSON (several samples, date/UUID detection, per-language options). |
| Everyday utilities (`/utils`) | Convert units (length, weight, volume, area, time, pressure, energy, power, angle, fuel economy and more), make a strong password, switch number bases, and generate placeholder text. |
| Text tools (`/text`) | Compare texts, test regular expressions and globs, change case or make slugs, count words with readability, inspect Unicode and invisible characters, make test data, and build tables. |

The sidebar (and the phone menu) has a search box that filters the tool list as you type; Enter opens the first match and Escape clears it.

## Speech models

The Transcribe mode of the Audio tool runs OpenAI Whisper on the CPU in a Web Worker through `@huggingface/transformers` (4.3.2, Apache-2.0, pinned) and `onnxruntime-web` (MIT, single thread, WebAssembly; no `SharedArrayBuffer`, so no COOP/COEP is needed). **Everything is self-hosted**: nothing is loaded from Hugging Face, a CDN or any other origin at run time, the CSP is unchanged (`connect-src 'self' blob: data:`), and `env.allowRemoteModels = false` in the worker.

| Model | Files in `/models/` | Size | Source (fetched once by the operator) |
| --- | --- | --- | --- |
| Fast (Whisper tiny, multilingual, 8-bit) | `whisper-tiny-5332fcc/` | about 42 MB | `Xenova/whisper-tiny` |
| Better (Whisper base, multilingual, 8-bit) | `whisper-base-64da572/` | about 76 MB | `Xenova/whisper-base` |

The folder name ends with the first 7 characters of the pinned Hugging Face revision, because nginx serves `/models/` as `immutable`: to change a model, change the revision and the folder name together (`deploy/fetch-models.sh`, `deploy/models.sha256`, `core/speech/speech-models.ts`; a spec checks the three agree) and bump `SPEECH_CACHE` if saved copies must be replaced. Each folder holds `config.json`, `generation_config.json`, `preprocessor_config.json`, `tokenizer.json`, `tokenizer_config.json`, `onnx/encoder_model_quantized.onnx` and `onnx/decoder_model_merged_quantized.onnx` (the files transformers.js loads for `dtype: 'q8'`). The WebAssembly runtime (`ort-wasm-simd-threaded.{mjs,wasm}`, 14 MB; `onnxruntime-web` is a pinned **dev build**, `1.31.0-dev.20260914-…`, because that is what transformers.js 4.3.2 depends on) is copied by `angular.json` to `/ort/<onnxruntime-web version>/`, cached lazily by the service worker and listed in `offline.json` (so "Make available offline" on `/offline` includes it). The heavy list grew from the ffmpeg core alone to ffmpeg plus this runtime, so people who saved the video and audio tools earlier see them as not fully saved and must press "Make available offline" once more.

- **Fetch on the server** (once, and again only if `deploy/models.sha256` changes): `deploy/fetch-models.sh [target-dir]` (default `~/morph-live/models`). It is the only place that talks to huggingface.co, uses `curl` at the revisions pinned in the script, checks every file against `deploy/models.sha256` (sha256sum format), skips files that are already correct and prints the sizes. nginx serves the folder at `/models/` (an `alias` to the folder, no gzip, immutable cache, security headers; the hosting config lives in the production repo). The folder is not part of the build output, so redeploying the site does not touch it. If it is missing, the page says "The speech model is not installed on this server."
- **Development**: run `deploy/fetch-models.sh web/public/models` and `ng serve`. `web/public/models/` is git-ignored and `angular.json` excludes `models/**` from production builds (`npm run build` fails the offline check if `dist/` contains it; the development configuration keeps it so `ng serve` can serve it).
- **In the browser** a model is downloaded only when the visitor presses "Download model" (progress, cancel, retry; data-saver and storage checks), saved in the Cache API (`morph-speech-models-v2`; the v1 cache of earlier builds is deleted when found). "Remove all offline data" on `/offline` removes the saved models too, "Remove video, audio and speech engines" does not and removable in the Audio tool or on `/offline`. A download that delivers no data for 30 s fails as interrupted. After that, transcribing works offline. The sound is decoded and resampled to 16 kHz mono in the tab (`stt-audio.ts`, `stt-decode.ts`), moved to the worker and never uploaded. Files up to 2 h and 300 MB are accepted (100 MB when the browser cannot tell the length); the decoded sound is limited to 1 GB.
- **Limits**: accuracy depends on the language and the recording; the Fast model is clearly weaker, and translation to English is poor with it. Auto-detect is done by Morph (transformers.js assumes English): one decoding step on the first 30 s. Speed on a laptop CPU is roughly 3.5x real time with Fast and 1.7x with Better. Quality guards: silent stretches are not trusted (a piece of text lying completely in silence is dropped, and a file that is all silence never starts the model), text loops ("Thank you." many times) are collapsed, and Whisper's `<|0.00|>` markers are stripped everywhere. Progress follows the timestamp tokens, not the number of decoder passes (the library decodes one 30 s window in several passes), and stays at 99% until the result exists. The worker is ended after every run to free memory (the model reloads from the saved files).
- **Licenses**: Whisper weights and code MIT (OpenAI); the Xenova ONNX conversions are published under Apache-2.0 on Hugging Face; transformers.js Apache-2.0; onnxruntime-web MIT. `@huggingface/transformers` lists `onnxruntime-node` as a dependency, which downloads hundreds of MB of native files on install and is useless in a browser app, so `web/package.json` has an `overrides` entry that replaces it with `onnxruntime-common` (no install script).

## Other pages

- `/offline`: offline use (linked from the menu and the home page "Works offline" tile): connection status, "Make available offline" for the heavy ffmpeg files and the speech engine runtime, a "Speech models" section (saved models, size, remove) (progress, size, data-saver and low-storage checks), which tools work offline, storage in use and a "Remove offline data" control. `scripts/offline.mjs` writes `offline.json` (the lazily cached files and sizes) at build time and `npm run build` fails if a script, style or wasm file is not prefetched by the service worker, so a tool cannot silently stop working offline.
- Quick open (Ctrl+K, or ⌘K on a Mac; also the "Quick open" button at the bottom of the menu): a modal search over every tool, page and a few actions (tour, themes). Recent and favorite tools come first. `core/palette/`: pure ranking in `palette-items.ts`, the dialog (combobox + listbox, arrow keys, Enter, Esc) in `palette.ts`.
- Help drawer: every tool page has a "? Help" button above the tool. It opens a side panel (native modal dialog) with three steps for that tool and, for text tools (JSON, YAML, data converter, types, encode, hash, QR, text), a "Use this example" button that fills the tool with a sample, handed over like a result sent from another tool (the page is entered again without a new history entry). `core/help/`: texts and samples in `help-data.ts` (the English text is the i18n key; `help.spec.ts` checks every ready tool has help and a Polish translation), the panel in `help.ts`. Add help for every new tool there and translate it in `lang/<code>/tools/help.ts`.
- Full screen for text panes: input and output panes of the text tools (JSON, YAML ⇄ JSON, Data, Format, curl, Encode, Markdown, SVG, Query, Types, Data URI, Text and diff, OpenAPI input) have an expand button in their header. It makes the pane fill the screen; Esc or the button again goes back; the rest of the page is inert meanwhile. To add it to a pane, put `<app-fullscreen />` last in its `.pane-head` (a `<section>` around the pane is required) and import `FullscreenToggle` from `shared/fullscreen.ts`; the styles are the global `.morph-fs` in `styles.scss`.
- Send to… (tool chaining): results of JSON formatter, YAML ⇄ JSON, Encode & decode, Hash (Base64/URL view) and JSON to types have a "Send to…" menu that opens the next tool with the text filled in (`core/handoff/handoff.ts`, `shared/send-to.ts`). The text is kept only in this tab's memory for a few seconds, is never stored or sent anywhere, and is limited to 2 million characters. To make a tool a target, call `inject(Handoff).take('<tool id>')` in its page and add the flow to `FLOWS`.
- `/open` ("Open with…"): drop a file on the home page, open one with the installed app ("Open with Morph", manifest `file_handlers`) or share a link or text to Morph (manifest `share_target`, GET `open?title&text&url`) and pick a tool. Matching lives in `core/files/file-handoff.ts` (`matchTools`: extension or MIME type, one rule per tool). Text files go over as text through `Handoff`; other files go through `FileHandoff` and the tool takes them in its constructor (csv, image, photo, video, audio, pdf, docs, svg). Files and text stay in this tab's memory, are forgotten on leaving the page or 10 s after the hand-over, and shared text is removed from the address bar (it does travel once in the GET address, so a server access log can contain it; the privacy page says so). The page is `noindex`. Not supported: receiving files shared from other apps (needs a POST share target and a custom service worker); `launchQueue` and `file_handlers` need an installed Chromium PWA.
- Settings backup (on `/privacy`, "Move your settings"): saves favorites, recent tools, theme, language and guide progress to `morph-settings.json` and loads it back (`core/settings/`). Only the keys in `BACKUP_KEYS` are read or written, so a file can never set the install ID or the statistics choice; values are checked and size-limited.
- `/shortcuts`: every keyboard shortcut (also in the menu and quick open). The list is `SHORTCUT_GROUPS` in `pages/shortcuts/shortcuts-page.ts`; add a row there when you add a shortcut. Some shortcuts can be changed on that page (Quick open, Markdown bold/italic, CSV undo/redo): press Change, then the new keys; Reset and Reset all go back to the original keys. The choice is kept in this browser only (`morph.shortcuts`, part of the settings backup). The rules (which keys are allowed, browser-reserved keys, clashes) are pure code in `core/shortcuts/shortcut-keys.ts`; `Shortcuts` (`shortcuts.service.ts`) holds the current keys. To make another shortcut changeable, add an action to `ACTIONS`, give its row in `SHORTCUT_GROUPS` the same `id`, and ask `Shortcuts.matches(event, id)` where the key is handled (a spec checks the page and `ACTIONS` agree).
- Offline use and installing only work on a secure address (https with a trusted certificate, or `http://localhost`) in a production build. When they cannot work, the Offline page and the Guide's offline and install steps say why (insecure address, browser without service workers, or a development copy) instead of showing a dead button; the check is `offlineBlock` in `core/offline/offline.ts`. To try them on a phone or another computer on your network, serve a production build over https (for example with a mkcert certificate or a tunnel).
- Guide (`/guide`): the install step shows per-browser instructions (Chrome, Edge, Android, Samsung Internet, iPhone/iPad Safari, Safari on Mac, Firefox) with the detected browser first, an Install Morph button where the browser offers one, an offline-ready status, and notes on updating, testing offline and removing the app. Nothing is sent anywhere.
- Sidebar: search, favorites and the tools in five collapsible groups (Convert, Edit, Inspect, Generate, Secure; closed until opened, the group of the current tool opens itself, searching opens all). Language, theme and the other pages are at its bottom; on phones the same sits in the Menu panel.
- Themes (Auto, Light, Dark, Midnight, Paper, Forest): a dropdown at the bottom of the menu next to the language picker (`core/theme/`); the choice is kept in this browser only.
- Languages (English, Polski, Українська, Deutsch, Español, Français, Português (Brasil), Italiano, Türkçe): a picker at the bottom of the menu; the choice is kept in this browser only (`morph.lang`), the first visit follows the browser language. Runtime translation: in templates write `i18n.t('English text')` (inject `I18n` from `core/i18n/i18n.service`); the English text is the key and the fallback, `{name}` placeholders are filled from the second argument, and `i18n.rich('... [link words] ...')` returns parts so a link can sit inside a sentence. Each language is its own lazily loaded chunk: `core/i18n/lang/<code>/{shell,open,offline,privacy,feedback}.ts` merged by `index.ts` (so the main bundle holds no translations; `dictionaries.ts` lists the loaders). Every page is translated: the shell, home, shortcuts, Open with, Offline, Privacy, Feedback, the Guide and all tool pages (`core/i18n/lang/<code>/tools/<tool>.ts`, shared words in `tools/common.ts`). When you add or change a tool page, wrap its text in `i18n.t(...)` and add the keys to all language files (`tools/<tool>.ts`); a spec fails if keys or placeholders differ between languages. Messages from pure domain code stay English there and are translated where shown (`i18n.t(error)`); messages with embedded library details stay English. `<main lang>` follows the shown language (`contentLang` in `app.ts`). **To add a language:** add it to `Lang` and `LANGS` in `core/i18n/i18n.ts`, add `core/i18n/lang/<code>/` and `core/seo/lang/<code>.json` (SEO texts) with the same files and keys, add a loader in `dictionaries.ts` and the import in `core/i18n/test-dicts.ts` (a spec fails if keys or `{placeholders}` differ). The wording is machine-assisted and has not had a native review.
- `/guide`: interactive guide: checklist, live demo, a spotlight tour of the real UI (progress stays on the device) and four 3-step "Recipes" (shrink a photo for e-mail, remove location from a photo, merge PDFs, make a GIF smaller; `RECIPES` in `pages/guide/guide.ts`, translated in `lang/<code>/tools/guide.ts`). Linked from the top of the sidebar and the mobile top bar (with a dot until the tour is done) and, on a visitor's first visit, from a welcome dialog (Start the tour / Open the guide / Not now) shown once per device, or once per page load if the browser blocks storage (`core/tour/welcome.ts`; it waits while someone is typing or the phone menu is open).
- `/feedback`: bug / feature form; messages go to the `feedback` table (see the API config below).
- `/privacy`: what is and is not sent, and the statistics switch.

## How it is built (Claude Code agents and skills)

Morph is developed with [Claude Code](https://claude.com/claude-code). The project-specific helpers live in `.claude/` and are part of this repository.

**Agents** (`.claude/agents/`):

| Agent | Role |
| --- | --- |
| `team-lead` | breaks a feature into small tasks, hands them to the other agents and checks the result against `docs/design` |
| `developer` | implements one task in the Angular app (`web/`) or the .NET API (`server/`), following clean architecture with vertical slices |
| `code-reviewer` | reviews the diff for correctness bugs, security issues and missing tests before a pull request; read-only |
| `tester` | writes and runs tests (unit, component, API integration, offline and stats-privacy checks) and drives the app in a real browser with Playwright |

`code-reviewer` and `tester` run on every non-trivial change. Claude Code's built-in general-purpose subagents are used too (for example the machine-assisted translations into the eight other languages, which still need a native speaker's review).

**Skills** (`.claude/skills/`), loaded when the work touches that area:

| Skill | Covers |
| --- | --- |
| `angular-conventions` | tool slices, workers behind a typed runner, signals and OnPush, PWA and service-worker config |
| `dotnet-conventions` | API endpoints, validation, repositories, rate limiting and tests |
| `ux-ui-review` | layout, states, touch targets, contrast, themes, motion and copy of every page |
| `seo-discoverability` | metadata, sitemap, llms.txt, structured data and per-tool pages |
| `security-privacy-review` | checklist for stats, API, file handling, service worker, dependencies and deploy config |
| `icon-design` | the logo, app icon, favicon and social image |

The security audit of the API and the web app was run with the open-source [`security-audit` skill](https://github.com/cloudflare/security-audit-skill) (MIT, Cloudflare; version 3073158). It is not copied into this repository: install it into your own `~/.claude/skills/` to repeat the audit.

## Repository layout

```
web/      Angular app (standalone components, lazy routes, PWA)
server/   .NET 11 minimal API that ingests anonymous stats (Native AOT ready)
deploy/   DEVELOPMENT ONLY: docker compose for dev dependencies (Postgres, Grafana), and the model fetch script. The production deployment config lives in a separate repository (see deploy/README.md)
server/Dockerfile, web/Dockerfile, web/docker/   container images (API and nginx with the built UI), see docs/docker-images.md
docs/     design notes
.claude/  project agents and skills
```

## Search and AI-agent discoverability

Morph is client-rendered, so `npm run build` (in `web/`) also runs `scripts/seo.mjs`. It writes a static HTML page for every tool (`/json/index.html` and so on) with its own title, description, canonical URL, Open Graph and Twitter tags, JSON-LD and readable fallback text, plus `sitemap.xml` (tools, Guide, Offline, Shortcuts and Privacy in every language; Feedback is left out), `robots.txt`, `llms.txt` and `llms-full.txt`. The tool list comes from `web/src/app/core/tools/tool-registry.ts`, so a new tool is picked up automatically (unit tests fail if it is not).

- Set `SITE_URL` to the public origin for the deploy build, for example `SITE_URL=https://morph.example npm run build`. Without it the build works but skips canonical URLs, the sitemap and absolute Open Graph URLs.
- Host the output with `/<tool>` served from `/<tool>/index.html`, and unknown addresses answered with the build's `404.html` and a real 404 status (nginx: `try_files $uri $uri/index.html =404;` and `error_page 404 /404.html;`). Hosts that can only fall back to `index.html` still work, but unknown addresses then look like the home page to search engines.
- **Languages have their own addresses**: English stays at `/json`, other languages live under a prefix (`/pl/json`, `/uk/json`, `/de/json`). The build writes a static page for every tool and page in every language from `web/src/app/core/seo/lang/<code>.json` (titles, descriptions, tool names and descriptions, the one file also used by the app for tab titles and meta tags), with `<html lang>`, a prefixed canonical, `hreflang` alternates for every language plus `x-default` (English), `og:locale`, translated JSON-LD, and a sitemap that lists every language version with `xhtml:link` alternates. In the app, `APP_BASE_HREF` is taken from the address prefix (`baseFor` in `core/i18n/i18n.ts`), so routes and `routerLink`s keep their plain paths; the language picker opens the same page under the other prefix, and `main.ts` sends a first-time visitor on an unprefixed address to their stored or browser language before the app starts (an explicit choice of English is kept). `SeoService` keeps canonical and `hreflang` right while navigating. A new language needs its JSON file here (a spec fails if it is missing or incomplete), plus the interface dictionary.
- The build regenerates `ngsw.json` after rewriting pages, so the service worker's file hashes stay correct.
- Guidance for contributors and for Claude lives in `.claude/skills/seo-discoverability` and `.claude/skills/ux-ui-review`.

## Privacy in one paragraph

Files and text never leave the browser. After a conversion the app queues a content-free event (tool, converter, file extensions, byte size, ok/error, a sanitized error message, app version, time zone, locale and a random install ID) and sends it in batches when online. The server validates it again, never stores IPs (only used in memory for rate limiting) and rejects anything that looks like content. Users can turn statistics off on the Privacy page: nothing is queued or sent, and the queue and install ID are deleted. See `docs/design/` for the full schema.

## Run it locally

Prerequisites: Node 22, .NET 11 SDK, Docker (for Postgres and Grafana).

```bash
# 1. dev dependencies (Postgres, Grafana); copy deploy/.env.example to deploy/.env first and set your own values
docker compose -f deploy/compose.yml --env-file deploy/.env up -d

# 2. API (http://localhost:5216; creates the schema in Development)
dotnet run --project server/src/Morph.Api

# 3. web app (http://localhost:4200, proxies /api to the API)
cd web && npm ci && npx ng serve
```

Grafana is on http://localhost:3000 with the "usage" dashboard provisioned. Postgres and Grafana bind to 127.0.0.1 only.

## Test and build

```bash
cd web && npm run check:assets && npx ng test --no-watch && npm run build && npm run check:docx
dotnet build server/Morph.slnx -c Release && dotnet test server/Morph.slnx -c Release --no-build
```

Server build rules live in `server/` (and `global.json` at the root): `Directory.Build.props` (target framework, nullable, warnings as errors, analyzers at `latest-recommended` with code style enforced in the build, deterministic and CI builds), `Directory.Packages.props` (central package management: all NuGet versions are listed there and the csproj files only name the packages, so add or bump a version in that one file), `.editorconfig` (formatting, naming and analyzer severities) and `global.json` in the repository root, so it applies to commands run from there (SDK 11.0.100 or a newer 11.0 feature band, prerelease allowed). Logging uses `[LoggerMessage]` source generators (analyzer CA1848). A new warning fails the build; fix it or set its severity in `.editorconfig` with a reason. Check Native AOT locally with `dotnet publish server/src/Morph.Api -c Release -o /tmp/api`.

CI (`.github/workflows/ci.yml`) runs the same, plus `npm audit` and a .NET vulnerable-package check, with read-only token permissions.

Visual check: `web/scripts/ui-sweep.mjs <base-url> <out-dir>` opens every page at 1280 and 390 px in light and dark, saves screenshots and exits non-zero on horizontal overflow (needs `playwright-core` on `NODE_PATH` and Chrome; run it against a served `dist/web/browser`). Layout rule: `shared/tool-page.scss` gives every `section` `flex-direction: column`, so a section used as a row (an options bar) must set `flex-direction: row` itself.

Do not run `npm ci` while `ng serve` is running: it deletes `node_modules` under the watcher and the dev server stops recompiling. Restart it afterwards.

## Server configuration

| Setting | Default | Notes |
| --- | --- | --- |
| `ConnectionStrings:Morph` | local Postgres | set explicitly outside development |
| `Cors:Origins` | `http://localhost:4200` | set to the app origin in production |
| `RateLimit:PermitsPerMinute` | 30 per IP (per /64 for IPv6) | |
| `Retention:Months` | 13 | stats older than this (by the time the server received them) are deleted; `0` keeps everything |
| `Retention:IntervalHours` | 24 | how often the cleanup runs; it also runs about a minute after start-up. If you change the retention period, update the sentence on the Privacy page (`web/src/app/pages/privacy/privacy-page.html`) too |
| `ForwardedHeaders:Enabled` + `KnownProxies` and/or `KnownNetworks` | off | behind a reverse proxy, enable it and list the proxy's addresses (`KnownProxies`, single IPs) or CIDR ranges (`KnownNetworks`, for proxies whose address changes, e.g. `10.42.0.0/16` for Kubernetes pods; env `ForwardedHeaders__KnownNetworks__0`). At least one list is required or the API refuses to start. Only `X-Forwarded-For` from those peers is trusted; any other peer cannot choose its address |
| `RateLimit:FeedbackPerHour` | 5 | feedback messages per hour per IPv4 address (or IPv6 /64). Needs `ForwardedHeaders` behind a proxy, or everyone shares one bucket |
| `Database:AutoMigrate` | on in Development only | creates tables (`stats_events`, `feedback`) and indexes at start-up. In production run it once after deploying a version that adds a table, or `POST /api/feedback` fails with 500. On a large existing table, create `ix_stats_events_received_at` yourself first with `CREATE INDEX CONCURRENTLY` |

Read feedback in the Grafana dashboard's last panel, or `SELECT * FROM feedback ORDER BY created_at DESC`. Mark handled with `UPDATE feedback SET status='done' WHERE id=…` and delete a person's message on request with `DELETE FROM feedback WHERE id=…`.

## Notes for contributors

- Layout, per tool: one flat folder `src/app/tools/<tool>/` (page, services, workers, pure logic and specs side by side); heavy work runs in a Web Worker behind a `ToolRunner`.
- Add a tool in three places: the tool slice, `core/tools/tool-registry.ts` and `app.routes.ts`.
- Stats must stay content-free. Run the `security-privacy-review` checklist (`.claude/skills`) before changing the stats pipeline, API, file handling or deploy config.
- Opening a .docx is guarded against zip bombs twice: the sizes in the zip header are checked first, then every entry is inflated through the browser's `DecompressionStream` and counted, stopping at 200 MB (`tools/docs/zip-size.ts`), because the header can lie. Records are read until the signature stops matching, like the unzip library does, so a wrong entry count cannot hide any.
- `npm run check:docx` opens the built app in Chrome (via `playwright-core`, `CHROME=/usr/bin/google-chrome` by default) and previews a generated .docx. Run it after `npm run build`. It exists because every .docx once failed in the production bundle (mammoth's API sits on `default` there) while the Node unit tests passed; `tools/docs/mammoth-api.ts` handles both shapes.
- The ffmpeg core is served from `/ffmpeg/<core>-<lib>/`. After upgrading `@ffmpeg/*`, update `FFMPEG_CORE_VERSION` and `angular.json`; `npm run check:assets` tells you if they drift.
- The PDF tool's "Text & images" mode uses `pdfjs-dist` (Apache-2.0, pinned exactly). It is loaded with a dynamic `import()` only when you press Extract or Save, so it is a lazy chunk; its worker is `tools/pdf/pdfjs.worker.ts` (a one-line import of `pdfjs-dist/build/pdf.worker.mjs`), bundled by esbuild and prefetched by the service worker like the other workers. Pages are drawn on a canvas on the main thread (at most 16 million pixels per page, 200 pages per run). Extraction runs on this device only; the usage event is content-free (tool `pdf`, converter `text` or `images`, extension and size). Known limits: pdf.js's wasm decoders (JPEG 2000 images), CMap files and standard-font data are not shipped, so JPEG 2000 images and some non-embedded CJK or standard fonts can render incompletely (text extraction still works); password-protected PDFs are rejected with a message; scanned PDFs have no text layer and OCR is not available.
- The PDF tools need the standard font files of pdf.js for PDFs that do not embed Helvetica, Times, Courier or Symbol. They are served from `/pdf-fonts/<pdfjs-dist version>/` (copied from `node_modules/pdfjs-dist/standard_fonts` by `angular.json`, about 820 KB, fetched only when a PDF needs them, cached lazily by the service worker, listed in `offline.json`, immutable in nginx). After upgrading `pdfjs-dist`, update `PDFJS_VERSION` in `tools/pdf/pdf-assets.ts` and the `angular.json` output folder; `npm run check:assets` fails when they drift.
- **OCR for scanned PDFs** (the "Scan pages (OCR)" button of the PDF tool's Text & images mode, and the Image toolkit's "Image to text (OCR)" tab for single images; the usage event is content-free: tool `photo`, converter `ocr`, extension and size) uses `tesseract.js` and `tesseract.js-core` (Apache-2.0, same version, pinned). Everything is served from our own origin and nothing is fetched from another site: the worker and the three LSTM WebAssembly builds (plain, SIMD, relaxed SIMD; the browser loads one, about 3.9 MB) are copied by `angular.json` into `/ocr/<version>/` and cached lazily by the service worker (`ocr` group, listed in `offline.json`); `createWorker` is started with `workerPath`, `corePath` and `langPath` pointing there and `workerBlobURL: false`. The library is a lazy chunk imported only when OCR starts (`core/ocr/ocr.ts`, shared by the PDF tool and the Image toolkit), and cancelling terminates its worker. The **language data** (tessdata_fast: English, German, French, Spanish, Italian, Portuguese, Polish, Ukrainian, Turkish, 0.6 to 2 MB each gzipped) is not part of the build. `deploy/fetch-ocr-data.sh [target-dir]` downloads it once from the pinned commit of `tesseract-ocr/tessdata_fast`, checks every file against `deploy/ocr-data.sha256`, and writes `<lang>.traineddata.gz` into `tessdata-fast-<commit>/`; for development run `deploy/fetch-ocr-data.sh web/public/ocr-lang` (git-ignored, excluded from production builds, and `npm run check:assets` and the offline check fail if it ends up in `dist`). The host serves it at `/ocr-lang/` (immutable). The engine downloads a language file only when that language is first used and keeps it in the browser (IndexedDB), so OCR works offline for languages already used. If the file is missing on the host the page says "The OCR language data is not installed on this server." After upgrading `tesseract.js`, update `OCR_VERSION` in `core/ocr/ocr-assets.ts` and the `ocr/<version>` outputs in `angular.json`; to change the language data, change the commit in the script, the hash list and `OCR_LANG_FOLDER` (a spec compares the script and the folder). Limits: accuracy depends on scan quality and language (fast models); pages are read one after another (about 2 to 5 seconds each); up to 200 pages per run; handwriting and complex layouts are not handled well; tick "Also make a searchable PDF" to get `searchable.pdf`: each page is drawn as a JPEG and the engine writes a one-page PDF with the recognised text behind the picture (`recognize(..., { pdf: true })`), and the pages are joined with the merge operation. The original pages are not kept (vector content and links are lost), and the file is often larger than the scan because the pages are redrawn at about 216 dpi.
- The jq engine for the JSON query tool is served from `/jq/<version>/jq.wasm` (copied from `node_modules/jq-wasm` by `angular.json`, cached lazily by the service worker, immutable in nginx). After upgrading `jq-wasm`, update `JQ_VERSION` in `tools/query/jq-assets.ts` and the `angular.json` output folder; `npm run check:assets` fails when they drift.
- The speech engine runtime is served from `/ort/<version>/` (copied from `node_modules/onnxruntime-web` by `angular.json`, lazy in `ngsw-config.json`, immutable in nginx). After upgrading `@huggingface/transformers` (which pins `onnxruntime-web`), update `ORT_VERSION` in `tools/audio/stt-assets.ts` and the `angular.json` output folder; `npm run check:assets` fails when they drift. The models are in [Speech models](#speech-models); `npm run build` fails if `dist/` contains `models/`.
- The app version is `web/package.json`'s `version` (shown in the sidebar and sent with stats).
- The ffmpeg.wasm build here crashes with VP9 and Opus; WebM uses VP8 and Vorbis.

## License

Copyright (c) 2026 Oleksandr Papish. All rights reserved (see [LICENSE](LICENSE)). The source is public to read; it is not open source, and reuse needs written permission. Third-party components keep their own licenses.
