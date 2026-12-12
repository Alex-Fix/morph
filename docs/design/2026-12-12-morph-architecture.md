# Morph: initial architecture

Date: 2026-12-12 · Status: agreed (worker-per-tool confirmed by Alex); implementation not started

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
- `.claude/agents/`: team-lead, developer, tester, etc.
- `docs/design/`

**Frontend**
- Clean architecture with vertical slices: `src/app/tools/<tool>/{domain,application,infrastructure,ui}`, plus `core/` (shell, stats outbox, runner abstractions).
- Each tool is a lazy-loaded route. A tool's wasm is loaded only when the tool opens.
- Execution model (option B): each tool runs in its own Web Worker (Comlink) behind a typed `ToolRunner<TIn, TOut>` port. The UI gets progress and cancel and is never blocked. Trivial tools (JSON) may run inline behind the same port.
- PWA: service worker precaches the shell and tool bundles, including wasm assets, for offline use.
- Stats outbox: tools emit content-free events. They are stored in IndexedDB and flushed in batches to the API on `online` and on startup. Events are retried and idempotent via client-generated event IDs.
- Identity: a random anonymous install ID in localStorage. No other identifier.

**Stats event schema (the allowlist; nothing else is sent)**
`eventId, installId, occurredAt, tool, converter, inputExt, outputExt, sizeBytes, status (ok|error), errorType, errorMessage (sanitized, truncated), appVersion, timeZone (IANA, e.g. Europe/Warsaw), locale (e.g. pl-PL)`
- The server adds `receivedAt`. The IP is never stored. It is used in memory only for rate limiting.
- Location is coarse and browser-derived: `timeZone` and `locale` from `Intl`. Grafana maps timeZone to a country with a lookup table. Users can spoof it, which is acceptable for stats.
- Error messages are sanitized client-side, with no file names or paths. The server validates length and shape.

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
- Stats retention period?
- Hosting and deploy target (later)?
- Which wasm libs for image, PDF and video (for example ffmpeg.wasm, pdf-lib, a Squoosh-style codec set)? Decide per tool.
