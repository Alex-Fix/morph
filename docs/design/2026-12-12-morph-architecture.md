# Morph: initial architecture

Date: 2026-12-12 · Status: agreed (worker-per-tool confirmed by Alex); implemented (see the Implementation notes at the end)

## Problem

Build "Morph", a browser toolbox (image convert, PDF split/merge, video convert, JSON minify/pretty, CSV viewer, more later).
- All file processing is client-side, using WebAssembly wherever possible. No file or file content ever reaches the server.
- The server only receives anonymous usage statistics: file extension, chosen converter, file size, and error info when something crashes.
- The app works fully offline. Stats are queued and sent when the connection returns.
- Tools are lazy-loaded modules.

## Decision

**Repo:** monorepo.
- `web/`: Angular (plain CLI, standalone components, lazy routes).
- `server/`: .NET 11 minimal API.
- `deploy/`: docker compose for dev dependencies (Postgres, Grafana).
- `.claude/agents/`: team-lead and the web, API and extension developers; generic reviewers and testers are shared (see `.claude/README.md`).
- `docs/design/`

**Frontend**
- Vertical slices, one flat folder per tool: `src/app/tools/<tool>/` (page, services, workers, pure logic and specs together; layer subfolders were dropped as needless ceremony), plus `core/` (shell, stats outbox, runner abstractions).
- Each tool is a lazy-loaded route. A tool's wasm is loaded only when the tool opens.
- Execution model (option B): each tool runs in its own Web Worker (Comlink) behind a typed `ToolRunner<TIn, TOut>` port. The UI gets progress and cancel and is never blocked. Trivial tools (JSON) may run inline behind the same port.
- PWA: service worker precaches the shell and tool bundles, including wasm assets, for offline use.
- Stats outbox: tools emit content-free events. They are stored in IndexedDB and flushed in batches to the API on `online` and on startup. Events are retried and idempotent via client-generated event IDs.
- Identity: a random anonymous install ID in localStorage. No other identifier.

**Stats event schema (the allowlist; nothing else is sent)**
`eventId, installId, occurredAt, tool, converter, inputExt, outputExt, sizeBytes, status (ok|error), errorType, appVersion, timeZone (IANA, e.g. Europe/Warsaw), locale (e.g. pl-PL)`
- `inputExt` is a known extension from a fixed list (`web/src/app/core/stats/known-ext.ts`) or a fixed word such as `other`, `none` or `img`: what follows the last dot can be part of a file name. Audio and video repeat it in `converter` (`mov-to-mp4`). `StatsService` checks both again when an event is queued and when it is sent (#264).
- Older app versions can still send a piece of a file name there, so the server applies the same rules before it stores an event (`Features/Stats/Ingest/KnownExtensions.cs`, #267): an unknown `inputExt` or `outputExt` becomes `other`, and `smith-to-mp4` of audio or video becomes `unknown-to-mp4`. It maps instead of rejecting, because a rejected event is lost. The two lists must be the same: add an extension to both files, a server test compares them.
- The server adds `receivedAt`. The IP is never stored. It is used in memory only for rate limiting.
- Location is coarse and browser-derived: `timeZone` and `locale` from `Intl`. Grafana maps timeZone to a country with a lookup table. Users can spoof it, which is acceptable for stats.
- `errorType` is a word from a fixed list (`web/src/app/core/stats/error-kind.ts`): the `kind` of an error that a tool raised, or the name of an error that browsers throw. Anything else is `unexpected`. The message of an error is never sent, also not for expected errors: `JSON.parse` and the libraries quote the file or its name in it, and the filter used before (`sanitizeErrorMessage`) let names such as `Mr.Kowalski` through (#267). `StatsService` applies the rule when an event is queued and when it is sent, so a tool can pass any caught error to it. A new kind goes into that list; a web test compares it with the source.
- `errorMessage` is not part of an event any more. Older app versions still send it; the server accepts the event and ignores the text, whatever it holds (`StatsEvent` has no such property, so the JSON reader skips it), and never stores or logs it. The `error_message` column stays, empty for new events; older rows keep theirs until the retention job deletes them.
- Older app versions can also send any error name as `errorType`, so the server stores one that is not in the list as `unexpected` (`Features/Stats/Ingest/KnownErrorKinds.cs`). Add a new kind to both files; a server test compares them.

**Backend**
- .NET 11 minimal API, vertical slices (`Features/Stats/Ingest`).
- Endpoint: `POST /api/stats` (batch, idempotent on `eventId`), plus health.
- Postgres via Dapper + Dapper.AOT and Npgsql, so the API can publish as Native AOT (EF Core is not AOT-friendly). Plain Postgres; Timescale can be added later for retention and rollups.
- The client IP is not stored (decision: browser-only location). Read it from forwarded headers only when the proxy is trusted, and only for the rate limiter.
- Rate limiting per IP (built-in ASP.NET Core `RateLimiter`, fixed or sliding window, 429 with Retry-After), plus payload size and batch size limits. CORS is restricted to the app origin.

**Observability:** Grafana with a Postgres datasource. Dashboards are provisioned as code in `deploy/grafana/`.

**Dev environment:** `docker compose up` brings up Postgres and Grafana. The API and web run on the host.

## Rejected alternatives

- Mimir or Prometheus for stats: made for numeric series, and per-event errors and sizes fit badly.
- ClickHouse: overkill at this scale.
- Nx monorepo: more tooling than needed now. We can migrate later if boundaries get messy.
- Main-thread WASM (A): freezes the UI on video and large PDFs.
- Shared worker pool (C): premature, and couples the tools.

## Change list

1. Scaffold the repo: `web/` (Angular CLI, PWA), `server/` (minimal API), `deploy/compose.yml`.
2. `core/`: `ToolRunner` port, worker host, stats outbox (IndexedDB), online flusher.
3. Tool slice: JSON minify/pretty.
4. Tool slice: CSV viewer.
5. API: `POST /api/stats`, Postgres schema and migration, validation, rate limiting.
6. Grafana provisioning and a first dashboard (usage by tool, errors, sizes).
7. Subagent definitions in `.claude/agents/`.
8. CI: build and test web and server.

## Open questions

- Privacy notice text in the app (what we share). No IP stored, so the stats stay anonymous.
- UI follows Apple Human Interface Guidelines (see the mockups artifact). Light theme first, dark theme later.
- Does the tool bundle precache wasm eagerly, or only after first use of a tool (storage vs offline guarantee)?
- Hosting and deploy target (later)?
- Which wasm libs for image, PDF and video (for example ffmpeg.wasm, pdf-lib, a Squoosh-style codec set)? Decide per tool.

## Implementation notes (2026-12-12)

Decisions made while building, resolving most of the open questions above.

- **Tools shipped:** JSON, CSV (viewer and editor), image (canvas APIs), PDF (pdf-lib), video (ffmpeg.wasm), Hash/Base64/JWT (WebCrypto) and QR code (qrcode-generator). The last two are light and run on the main thread behind the same stats rules.
- **wasm libs:** ffmpeg.wasm single-thread core (needs no SharedArrayBuffer; the pages are cross-origin isolated since #286, for the piano models). In this build libvpx-vp9 and libopus crash with "memory access out of bounds", so WebM is VP8 + Vorbis.
- **Offline vs storage:** the app shell and tool bundles are prefetched. The ~30 MB ffmpeg core is cached lazily on first use, so video conversion works offline only after it has been used once. It is served from a versioned folder (`/ffmpeg/<core>-<lib>/`) so caches cannot mix versions; CI checks the folder name.
- **Privacy UI:** a Privacy page lists exactly what is sent. A switch (default on, stored in localStorage) disables statistics: nothing is queued or sent, and the queue and install ID are deleted.
- **Stats pipeline hardening:** on 400/422 the client retries a batch event by event and drops only rejected events; other 4xx keep the events. The API refuses to start with forwarded headers enabled but no known proxies (the rate limiter would otherwise treat all users as one IP).
- **UI:** Apple HIG look, light theme. On phones the sidebar becomes a top bar with a collapsible menu. The Help button shares the first line of the tool's title there (#233). Tool icon colours give white text at least 4.5:1. The app version (from `web/package.json`) is shown in the sidebar. On desktop the sidebar has its own scroll, and its foot (Quick open, language, theme, links, version) scrolls with the tool list instead of being pinned (#231): pinned, it covered about 300 of 800 px.
- **Language of a first visit (#309):** no redirect by browser language, because Google appeared to show text of other languages for English addresses and advises against such redirects (it is not proven that its crawler triggered ours). The visitor stays on the page they opened and gets a small bar that offers their browser's language, in that language. A language they chose (`morph.lang`) still redirects; a closed bar (`morph.lang-offer`) does not come back. The installed app keeps following the browser language, since its start address is always `/`, and so does `/open`; closing the offer ends that for both, and they open in English. The bar stays away for the rest of the page load once a file or text has come in, because changing the language loads the page again. It is not in the static pages.

Still open:

- Stats retention: decided, 13 months, purged by a daily background job in the API (`Retention:Months`, `Retention:IntervalHours`). The Privacy page states it.
- Hosting and deploy target; Content-Security-Policy and security headers go with it.
- Dark theme.
- Outbox ordering (oldest-first trimming) and tighter `timeZone` validation.
