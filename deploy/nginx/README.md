# Serving Morph with nginx (reference)

This is a **reference** for what the app needs from its web server; the production deployment lives in a separate repository (see `../README.md`). The dev setup does not use it. Paths such as `~/morph-live/` are examples, not requirements.

1. Build the web app with the public address: `cd web && SITE_URL=https://morph.example npm ci && npm run build`.
2. Copy `web/dist/web/browser/*` to `/usr/share/nginx/html` and `web/dist/web/security-headers.conf` to `/etc/nginx/morph/security-headers.conf`. Both change with every build, so deploy them together.
3. Put `morph.conf` in `/etc/nginx/conf.d/` and point `upstream morph_api` at the API. Start the API with `ForwardedHeaders__Enabled=true` and `ForwardedHeaders__KnownProxies__0=<nginx address>`, so rate limiting sees real client addresses. This config sends the address nginx sees as `X-Forwarded-For`; if another proxy (a load balancer, a CDN, a TLS terminator) sits in front of nginx, first restore the real address with `set_real_ip_from <proxy>; real_ip_header X-Forwarded-For;`, or every visitor will share one rate-limit bucket, and set `Cors__Origins__0` to the site origin only if the API is on another origin (it is not here).
4. Copy `hsts.conf` to `/etc/nginx/morph/hsts.conf` too. Once https works for the whole domain, uncomment its `add_header` line (every location includes the file, because a location that sets its own headers drops the server-level ones).

5. Speech models (only for the Transcribe mode of the Audio tool): run `deploy/fetch-models.sh <dir>` once (default `~/morph-live/models`; about 120 MB; the only step that downloads from huggingface.co, checked against `deploy/models.sha256`) and make `location /models/ { alias <dir>/; ... }` in `morph.conf` point at that folder (the config uses `/usr/share/nginx/models/`; with Docker mount the folder there, with nginx on the host use the real path and keep the trailing slash). Then reload nginx. The folder is separate from the web root, so redeploying the site leaves it alone. `/models/` and `/ort/` have the same immutable caching as `/jq/`. The folder names carry the model revision (`whisper-tiny-5332fcc`), so a new model is a new address and the immutable cache is safe. Without step 5 everything else works and the page says "The speech model is not installed on this server."

With nginx on the host: change `upstream morph_api` to the API's address (for example `127.0.0.1:5216`), because `api:8080` only resolves inside a Docker network, and start the API with `ForwardedHeaders__KnownProxies__0=127.0.0.1`. The `real_ip_header X-Forwarded-For` advice in step 3 does not apply here; `CF-Connecting-IP` is used instead. `X-Forwarded-Proto` will say `http` because the tunnel talks to nginx over plain http; the API does not use it today.


## Health check

`GET /api/health` returns `{"status":"ok"}` (200) when the API can reach its database and `{"status":"unavailable"}` (503) when it cannot. It exposes no details, so it is safe to point an uptime monitor at it. The API also answers `GET /health` with `ok` on its own port, without touching the database, for a plain liveness probe.

## What the policy allows, and why

The Content-Security-Policy is written by `web/scripts/csp.mjs` at build time:

- Scripts: files from the same origin and the exact inline scripts of the build, by hash (the theme bootstrap and Angular's style loader). No `eval`. `'wasm-unsafe-eval'` is needed to compile ffmpeg.wasm.
- Styles: same origin and inline, because Angular adds component styles at run time. Style injection cannot run code.
- Connections: same origin only (`/api/stats`, the speech models under `/models/` and the engine under `/ort/`), plus `blob:` and `data:` for local files. Speech to text adds no origin: the models and the WebAssembly runtime are served by this nginx.
- Workers: same origin and `blob:`. Images and media: same origin, `data:` and `blob:`.
- Nothing may frame the app (`frame-ancestors 'none'`), no plugins, no forms, no other base URL.

ffmpeg.wasm runs single-threaded, so cross-origin isolation (COEP) is not required. If a future tool needs `SharedArrayBuffer`, add `Cross-Origin-Embedder-Policy: require-corp` to `OTHER_HEADERS` in `web/scripts/csp-lib.mjs`.

Existing visitors keep the old cached pages until their service worker updates, so the policy reaches them after their next update.

Other hosts: the build also writes `dist/web/browser/_headers` (Netlify and Cloudflare Pages format).

