# Morph

A browser toolbox. Convert, edit and inspect files **on your own device**: nothing you open is uploaded. Morph is a PWA (installable, works offline) and only sends anonymous usage statistics, which users can switch off.

## Tools

| Tool | What it does | How |
| --- | --- | --- |
| JSON formatter | Pretty-print or minify, with errors as you type | worker |
| CSV viewer | Open large CSV as a sortable, searchable table | worker |
| Image converter | PNG / JPEG / WebP | worker, native canvas APIs |
| PDF merge & split | Merge PDFs, extract pages and ranges | worker, pdf-lib |
| Video converter | MP4 (H.264/AAC), WebM (VP8/Vorbis), GIF | worker, ffmpeg.wasm (single thread, loaded on first use) |
| Hash, Base64 & JWT | SHA-1/256/384/512 of text or files, Base64 and URL encode/decode, JWT decoder (no signature check) | WebCrypto |
| QR code | Text or link to QR, save as PNG or SVG | qrcode-generator |

## Repository layout

```
web/      Angular app (standalone components, lazy routes, PWA)
server/   .NET 11 minimal API that ingests anonymous stats (Native AOT ready)
deploy/   docker compose for dev dependencies (Postgres, Grafana), an optional Cloudflare Tunnel, nginx config
docs/     design notes
.claude/  project agents and skills
```

## Search and AI-agent discoverability

Morph is client-rendered, so `npm run build` (in `web/`) also runs `scripts/seo.mjs`. It writes a static HTML page for every tool (`/json/index.html` and so on) with its own title, description, canonical URL, Open Graph and Twitter tags, JSON-LD and readable fallback text, plus `sitemap.xml`, `robots.txt`, `llms.txt` and `llms-full.txt`. The tool list comes from `web/src/app/core/tools/tool-registry.ts`, so a new tool is picked up automatically (unit tests fail if it is not).

- Set `SITE_URL` to the public origin for the deploy build, for example `SITE_URL=https://morph.example npm run build`. Without it the build works but skips canonical URLs, the sitemap and absolute Open Graph URLs.
- Host the output with `/<tool>` served from `/<tool>/index.html`, and unknown addresses answered with the build's `404.html` and a real 404 status (nginx: `try_files $uri $uri/index.html =404;` and `error_page 404 /404.html;`, see `deploy/nginx`). Hosts that can only fall back to `index.html` still work, but unknown addresses then look like the home page to search engines.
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
cd web && npm run check:assets && npx ng test --no-watch && npx ng build
dotnet build server/Morph.slnx -c Release && dotnet test server/Morph.slnx -c Release --no-build
```

CI (`.github/workflows/ci.yml`) runs the same, plus `npm audit` and a .NET vulnerable-package check, with read-only token permissions.

Do not run `npm ci` while `ng serve` is running: it deletes `node_modules` under the watcher and the dev server stops recompiling. Restart it afterwards.

## Server configuration

| Setting | Default | Notes |
| --- | --- | --- |
| `ConnectionStrings:Morph` | local Postgres | set explicitly outside development |
| `Cors:Origins` | `http://localhost:4200` | set to the app origin in production |
| `RateLimit:PermitsPerMinute` | 30 per IP | |
| `Retention:Months` | 13 | stats older than this (by the time the server received them) are deleted; `0` keeps everything |
| `Retention:IntervalHours` | 24 | how often the cleanup runs; it also runs about a minute after start-up. If you change the retention period, update the sentence on the Privacy page (`web/src/app/pages/privacy/privacy-page.html`) too |
| `ForwardedHeaders:Enabled` + `KnownProxies` | off | behind a reverse proxy both are required, or the API refuses to start |
| `RateLimit:FeedbackPerHour` | 5 | feedback messages per hour per IPv4 address (or IPv6 /64). Needs `ForwardedHeaders` behind a proxy, or everyone shares one bucket |
| `Database:AutoMigrate` | on in Development only | creates tables (`stats_events`, `feedback`) and indexes at start-up. In production run it once after deploying a version that adds a table, or `POST /api/feedback` fails with 500. On a large existing table, create `ix_stats_events_received_at` yourself first with `CREATE INDEX CONCURRENTLY` |

Read feedback in the Grafana dashboard's last panel, or `SELECT * FROM feedback ORDER BY created_at DESC`. Mark handled with `UPDATE feedback SET status='done' WHERE id=…` and delete a person's message on request with `DELETE FROM feedback WHERE id=…`.

## Notes for contributors

- Layout, per tool: `src/app/tools/<tool>/{domain,application,infrastructure,ui}`; heavy work runs in a Web Worker behind a `ToolRunner`.
- Add a tool in three places: the tool slice, `core/tools/tool-registry.ts` and `app.routes.ts`.
- Stats must stay content-free. Run the `security-privacy-review` checklist (`.claude/skills`) before changing the stats pipeline, API, file handling or deploy config.
- The ffmpeg core is served from `/ffmpeg/<core>-<lib>/`. After upgrading `@ffmpeg/*`, update `FFMPEG_CORE_VERSION` and `angular.json`; `npm run check:assets` tells you if they drift.
- The app version is `web/package.json`'s `version` (shown in the sidebar and sent with stats).
- The ffmpeg.wasm build here crashes with VP9 and Opus; WebM uses VP8 and Vorbis.
