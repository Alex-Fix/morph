# Serving Morph with nginx

1. Build the web app with the public address: `cd web && SITE_URL=https://morph.example npm ci && npm run build`.
2. Copy `web/dist/web/browser/*` to `/usr/share/nginx/html` and `web/dist/web/security-headers.conf` to `/etc/nginx/morph/security-headers.conf`. Both change with every build, so deploy them together.
3. Put `morph.conf` in `/etc/nginx/conf.d/` and point `upstream morph_api` at the API. Start the API with `ForwardedHeaders__Enabled=true` and `ForwardedHeaders__KnownProxies__0=<nginx address>`, so rate limiting sees real client addresses. This config sends the address nginx sees as `X-Forwarded-For`; if another proxy (a load balancer, a CDN, a TLS terminator) sits in front of nginx, first restore the real address with `set_real_ip_from <proxy>; real_ip_header X-Forwarded-For;`, or every visitor will share one rate-limit bucket, and set `Cors__Origins__0` to the site origin only if the API is on another origin (it is not here).
4. Copy `hsts.conf` to `/etc/nginx/morph/hsts.conf` too. Once https works for the whole domain, uncomment its `add_header` line (every location includes the file, because a location that sets its own headers drops the server-level ones).

## Publishing with a Cloudflare Tunnel (HTTPS without opening ports)

`deploy/compose.yml` has an optional `cloudflared` service (profile `tunnel`). Cloudflare terminates https and connects out to your server, so no inbound port is needed.

1. In Cloudflare Zero Trust create a tunnel and copy its token. Put it in `deploy/.env` as `CLOUDFLARE_TUNNEL_TOKEN=...`. The file is gitignored; never commit the token. If it leaks, roll it in the dashboard.
2. In the tunnel's **Public hostnames**, add your domain with the service `http://localhost:80` (the service runs on the host network, so `localhost` is the host's nginx).
3. Start it: `docker compose -f deploy/compose.yml --env-file deploy/.env --profile tunnel up -d cloudflared`.
4. Set `SITE_URL` to that https address for the web build, and enable HSTS (uncomment the line in `hsts.conf`) once the whole domain works over https.

`morph.conf` trusts `CF-Connecting-IP` from loopback only, so the API's rate limit sees visitors, not the tunnel. Keep nginx off the public internet (bind it to `127.0.0.1` or firewall port 80) so it is only reached through the tunnel.

With nginx on the host: change `upstream morph_api` to the API's address (for example `127.0.0.1:5216`), because `api:8080` only resolves inside a Docker network, and start the API with `ForwardedHeaders__KnownProxies__0=127.0.0.1`. The `real_ip_header X-Forwarded-For` advice in step 3 does not apply here; `CF-Connecting-IP` is used instead. `X-Forwarded-Proto` will say `http` because the tunnel talks to nginx over plain http; the API does not use it today.

If you enable Strict-Transport-Security in nginx, do not also set a different value in Cloudflare. `includeSubDomains` with a year-long max-age is hard to undo, so be sure every subdomain supports https first.

## Health check

`GET /api/health` returns `{"status":"ok"}` (200) when the API can reach its database and `{"status":"unavailable"}` (503) when it cannot. It exposes no details, so it is safe to point an uptime monitor at it. The API also answers `GET /health` with `ok` on its own port, without touching the database, for a plain liveness probe.

## What the policy allows, and why

The Content-Security-Policy is written by `web/scripts/csp.mjs` at build time:

- Scripts: files from the same origin and the exact inline scripts of the build, by hash (the theme bootstrap and Angular's style loader). No `eval`. `'wasm-unsafe-eval'` is needed to compile ffmpeg.wasm.
- Styles: same origin and inline, because Angular adds component styles at run time. Style injection cannot run code.
- Connections: same origin only (`/api/stats`), plus `blob:` and `data:` for local files.
- Workers: same origin and `blob:`. Images and media: same origin, `data:` and `blob:`.
- Nothing may frame the app (`frame-ancestors 'none'`), no plugins, no forms, no other base URL.

ffmpeg.wasm runs single-threaded, so cross-origin isolation (COEP) is not required. If a future tool needs `SharedArrayBuffer`, add `Cross-Origin-Embedder-Policy: require-corp` to `OTHER_HEADERS` in `web/scripts/csp-lib.mjs`.

Existing visitors keep the old cached pages until their service worker updates, so the policy reaches them after their next update.

Other hosts: the build also writes `dist/web/browser/_headers` (Netlify and Cloudflare Pages format).
