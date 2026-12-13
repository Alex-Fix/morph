# Serving Morph with nginx

1. Build the web app with the public address: `cd web && SITE_URL=https://morph.example npm ci && npm run build`.
2. Copy `web/dist/web/browser/*` to `/usr/share/nginx/html` and `web/dist/web/security-headers.conf` to `/etc/nginx/morph/security-headers.conf`. Both change with every build, so deploy them together.
3. Put `morph.conf` in `/etc/nginx/conf.d/` and point `upstream morph_api` at the API. Start the API with `ForwardedHeaders__Enabled=true` and `ForwardedHeaders__KnownProxies__0=<nginx address>`, so rate limiting sees real client addresses. This config sends the address nginx sees as `X-Forwarded-For`; if another proxy (a load balancer, a CDN, a TLS terminator) sits in front of nginx, first restore the real address with `set_real_ip_from <proxy>; real_ip_header X-Forwarded-For;`, or every visitor will share one rate-limit bucket, and set `Cors__Origins__0` to the site origin only if the API is on another origin (it is not here).
4. Once https works for the whole domain, enable the Strict-Transport-Security line in `morph.conf`.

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
