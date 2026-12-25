# Container images

Two images, built from this repository and published to the GitHub Container Registry (`ghcr.io/alex-fix/morph-api`, `ghcr.io/alex-fix/morph-web`), and with each release a third one that only holds source code (`ghcr.io/alex-fix/morph-sources`, [Source code of the images](#source-code-of-the-images)). Where and how they run (Kubernetes, secrets, backups, monitoring) is decided in the deployment repository; nothing here deploys anything.

## morph-api (`server/Dockerfile`)

Native AOT build of `server/src/Morph.Api` on a chiseled Ubuntu base (`runtime-deps`): no shell, no package manager, runs as the non-root user `app` (uid 1654). Listens on `8080` (`ASPNETCORE_HTTP_PORTS`).

```
docker build -t morph-api -f server/Dockerfile server
```

| Probe | Path | Meaning |
| --- | --- | --- |
| liveness | `GET /health` | `ok`, never touches the database |
| readiness | `GET /api/health` | 200 when the database answers, 503 when it does not |

Settings are environment variables (double underscore for nested keys; the full list is in the README, "API settings"): `ConnectionStrings__Morph` (required), `Database__AutoMigrate`, `Cors__Origins__0`, `ForwardedHeaders__Enabled`, `ForwardedHeaders__KnownProxies__0`, `RateLimit__PermitsPerMinute`, and so on. No secret is baked into the image. The image has no shell, so there is no container-level `HEALTHCHECK`; use the orchestrator's probes.

## morph-web (`web/Dockerfile`)

Builds the Angular app (`npm run build`, which also writes the per-tool pages, sitemap, CSP and offline manifest) and serves it with `nginx-unprivileged` (the `-alpine-slim` variant of the stable branch, `1.30`) on `8080`. That base has no curl, njs or extra nginx modules (image filter, XSLT, GeoIP); a deployment that used them inside this container has to bring its own. The engine of the C# sandbox is built from source in the same stage, with the .NET 11 SDK from `mcr.microsoft.com/dotnet/sdk` (not part of the final image). Security headers, cache rules (immutable for hashed files and versioned engine folders, `no-cache` for the service worker, pages and manifest), real 404s and the `/api/` proxy are in `web/docker/default.conf.template`.

```
docker build -t morph-web --build-arg SITE_URL=https://morph.example --build-arg VERSION=1.0.0 -f web/Dockerfile .
```

`SITE_URL` is required and is baked into canonical links, the sitemap and the social cards, so build one image per public address.

| Environment variable | Default | Use |
| --- | --- | --- |
| `API_UPSTREAM` | `api:8080` | `host:port` of the API. A Docker service name works. In Kubernetes use the full name (`api.<namespace>.svc.cluster.local:8080`): nginx does not apply search domains. It is looked up again every 10 seconds, so the API may restart without restarting this container. |
| `HSTS_VALUE` | empty (no header) | Set to `max-age=31536000` once the whole domain works over https. |
| `REAL_IP_FROM`, `REAL_IP_HEADER` | `127.0.0.1`, `X-Forwarded-For` | Address (or network) of the proxy in front of this container and the header it fills in. One address or network only, never `0.0.0.0/0` (visitors could then fake their address); neither may be empty. Set both when an ingress or tunnel sits in front, otherwise rate limiting sees one visitor. For Cloudflare use `CF-Connecting-IP`. |

Everything is inside the image, nothing is fetched at runtime: the libraries and engines (ffmpeg, speech and background-removal runtime, jq, SQLite engine, Python runtime (Pyodide, 13.5 MB), JavaScript engine (QuickJS-ng, 0.6 MB), C# engine (.NET and Roslyn, 21 MB), OCR engine, PDF fonts, Liberation fonts for Word to PDF, Text to PDF and PDF forms (4.4 MB, served at `/fonts/<version>/` with their licence)) come from the build, and the speech models (about 120 MB), the background-removal model (4.4 MB), the notes model (0.1 MB), the piano models (73 MB), the piano sound (7.3 MB) and OCR language data (about 12 MB) are downloaded during `docker build` by `deploy/fetch-models.sh` and `deploy/fetch-ocr-data.sh` from their pinned revisions and checked against `deploy/models.sha256` and `deploy/ocr-data.sha256`. They sit in their own build stage, so Docker reuses that layer until a script or hash list changes. The build therefore needs internet access (huggingface.co, raw.githubusercontent.com and the releases of this repository on github.com), the only place that does. The image is about 475 MB uncompressed. They are served at `/models/` and `/ocr-lang/` (immutable, no gzip). Every engine, model and font folder has a `NOTICE.txt` or `LICENSE.txt` with its licence, and `/licences/*.txt` holds the rest (see the README, "Third-party licences"); these text files are sent with `no-cache`, except in `/models/` and `/ocr-lang/`, so they can be corrected. The two fetch scripts copy the notices of the models and the language data from `deploy/notices/`. The licences of the Alpine packages are listed in the image itself, see [Licences inside the images](#licences-inside-the-images). The Python runtime is served at `/pyodide/<version>/` (immutable; `.mjs` as JavaScript, `.wasm` as `application/wasm`); its `NOTICE.txt` carries the MPL-2.0 text and the source links. The engine of the JavaScript sandbox is served at `/quickjs/quickjs-wasi-<version>/` (immutable; `.wasm` and `.so` as `application/wasm`), also with a `NOTICE.txt`. The engine of the C# sandbox is served at `/csharp/<hash>/` (immutable, with a `NOTICE.txt`); its two `*.worker.js` files carry a stricter Content-Security-Policy (`/etc/nginx/morph/sandbox-headers.conf`). A proxy in front must not replace that header, or the C# sandbox does not start.

Other endpoints: `GET /healthz` (`ok`, for probes, not logged) and `GET /version.txt` (the `VERSION` build argument, never cached). For a release tag (`v1.2.3`, `v1.2.3-rc1`) the same `VERSION` is also written into `package.json` before the Angular build, so the version the app shows and sends with its statistics matches the image tag; other builds keep the version from `web/package.json`. The container is read-only-rootfs friendly when `/tmp`, `/var/cache/nginx`, `/etc/nginx/conf.d` and `/var/run` are writable (for example `emptyDir` or tmpfs): the start script writes the config from the template into `conf.d`.

The API must be told which proxies to trust to see real addresses: `ForwardedHeaders__Enabled=true` and either `ForwardedHeaders__KnownProxies__0=<single IP>` or, when the proxy is a pod whose address changes (cloudflared behind the tunnel), `ForwardedHeaders__KnownNetworks__0=10.42.0.0/16` (the k3s pod range). The proxy must send the visitor in `X-Forwarded-For` (Cloudflare's does).

## Publishing

`.github/workflows/images.yml` builds all three images on every pull request that touches them (no push), and on a `v*` tag builds for `linux/amd64` (set the repository variable `IMAGE_PLATFORMS`, for example `linux/amd64,linux/arm64`, to add more; arm64 builds under emulation and the AOT step is slow) and pushes to `ghcr.io/alex-fix/` with the tags `<version>`, `<major>.<minor>` and `latest` (not for tags with a `-`, such as `v2.0.0-rc1`), using the repository's `GITHUB_TOKEN` (no other secret). `SITE_URL` for the published web image comes from the repository variable `SITE_URL`; a tag build fails when it is not set (pull requests use a placeholder). It is one job: both app images are built and checked, then `morph-sources:<version>` is pushed, then the two app images, so an app image is not published before its source image. The push steps build again from the build cache: this normally gives the images that were checked, but it is not guaranteed (after a cache miss `apk upgrade` or a moved base tag can bring other versions).

The web image runs `apk upgrade` while it is built, so security fixes of the Alpine packages released after the base image are included (a Trivy scan of the 0.1.0 image found 71 HIGH/CRITICAL findings in Alpine packages, all with fixes available; after the upgrade: 0). Rebuild and republish the images (new tag) regularly, because the fixes only arrive when you build. The API image (chiseled Ubuntu) scanned clean.

nginx itself is not an Alpine package here (it comes from nginx.org), so `apk upgrade` does not update it: it changes only with the base tag in `web/Dockerfile`. When nginx ends that branch (a new stable branch comes out about once a year, see https://nginx.org/en/CHANGES), move the tag to the new one.

## Licences inside the images

Design: `docs/design/2026-12-24-image-licences.md`. Both images have `/usr/share/licenses/morph/PACKAGES.txt`: the system packages of its final package database (for the web image also the versions that its `apk upgrade` replaced; see the known limit under [Source code of the images](#source-code-of-the-images)) with version, licence, licence texts and where its source is (nginx names no source commit, so its entry has the nginx.org source archive and packaging recipes). To read it:

```
docker create --platform linux/amd64 --name m ghcr.io/alex-fix/morph-api && docker cp m:/usr/share/licenses/morph ./licences && docker rm m
```

- **Web**: the list is made from the apk database before and after `apk upgrade` (the replaced versions are still in a lower layer; see the known limit under [Source code of the images](#source-code-of-the-images)). The texts are next to it in `texts/`. What the web app itself contains is in its own notices (`/usr/share/nginx/html/licences/`).
- **API**: the list is made from the dpkg status file of the base image and from the NuGet packages that were restored for the build. Each Ubuntu package keeps its copyright file in `/usr/share/doc/`; the common texts these files point to, which the base image leaves out, are added in `/usr/share/common-licenses/`. The notices of .NET come from its packages.

`docker build` stops when a package is new, when its licence changed or when a text is missing, and names it. This can also happen without a change in this repository, after an update of a base image. Then:

| Message | What to do |
| --- | --- |
| an Alpine package is not listed, or has another licence | Look at the package's recipe (`APKBUILD`) and source. Add or change its line in `web/docker/licences/packages.txt`; for a new text add the name and `{ "url": "..." }` (a fixed commit) to `sources.json` in the same folder and run `node scripts/image-licences.mjs --fetch` |
| an Alpine package names no source commit | Find where its source is published and add that address in `web/docker/packages.sh` |
| an Ubuntu package is not listed, or its copyright file changed | Read the copyright file in the base image, then add or change its line in `server/licences/ubuntu.txt` with the new sha256 |
| a NuGet package is not listed, or has another licence | Add or change its line in `server/licences/nuget.txt`: `binary` when its code is in the program (then with its texts), `build` when it only helps to build |

Never type or edit a licence text. The texts were taken once and are not compared with each new version of a package, so look at them when a package makes a big step. Checks: `node --test scripts/image-licences.test.mjs` (scripts, tables, hashes; also in CI) and `scripts/check-image-licences.sh <image>` (a built image; the image workflow runs it before it publishes). The script runs on amd64 only: other platforms (`IMAGE_PLATFORMS`) are not checked by it.

## Source code of the images

The GPL, LGPL and MPL ask for the matching source to be offered where the program is offered. `ghcr.io/alex-fix/morph-sources:<version>` holds it for the **system packages** of `morph-web` and `morph-api` of the same version (about 140 MB, most of it GCC and glibc). Each app image names it in `/usr/share/licenses/morph/SOURCE.txt` and in the label `io.github.alex-fix.morph.sources`. Images built any other way than by a release name none, and releases up to 0.1.1 have none.

It does not cover what the web app itself serves, such as FFmpeg (`@ffmpeg/core`) and Pyodide: for those see `/usr/share/nginx/html/licences/ffmpeg-source.txt` and the `NOTICE.txt` files next to the engines.

To read it:

```
docker create --platform linux/amd64 --name s ghcr.io/alex-fix/morph-sources:<version> && docker cp s:/sources ./morph-sources && docker rm s
```

`scripts/image-sources.mjs` fills it from the `PACKAGES.txt` of the two built images, so it follows what `apk upgrade` and the base images brought, including the versions that our own `apk upgrade` replaced. It takes every package whose licence names GPL or MPL (LGPL with them; a package under "BSD or GPL" too):

- **Alpine**: the whole recipe folder of the package at the commit that the package names (from Alpine's mirror on GitHub), and the source archives from `distfiles.alpinelinux.org`, each checked against the `sha512sums` of the recipe (a recipe with sources and no readable list stops the run).
- **Ubuntu**: the source package from Launchpad, each file checked against the sha256 that Launchpad gives, and every file that the `.dsc` lists has to be there with its hash.

The step stops, and nothing is published, when a source cannot be fetched or its hash differs. It needs `git` and internet access (github.com, distfiles.alpinelinux.org, launchpad.net), and runs on pull requests too, so a broken address shows before a release. A server that is down only needs the job to be run again. To run it by hand: copy `/usr/share/licenses/morph/PACKAGES.txt` out of both images under two different names, then `node scripts/image-sources.mjs <new folder> web.txt api.txt`.

- **Known limit:** only the final package database of each base image is read. A version that was replaced inside the layers of a base image itself (the nginx one) is still in those layers, but is not listed and its source is not collected.
- **Keep** every `morph-sources` version as long as the app images of that version can be pulled. Delete them together or not at all.
- **After the first release** make sure the `morph-sources` package is public, like the two app images: otherwise the source is not offered. Check by pulling it without signing in.
- The lists are read from the amd64 images. Other platforms (`IMAGE_PLATFORMS`) are built from the same recipes and source packages, but nothing checks that their versions are the same.

## Local smoke test

```
docker network create morph
docker run -d --name pg --network morph -e POSTGRES_PASSWORD=dev -e POSTGRES_DB=morph postgres:17
docker run -d --name api --network morph -e "ConnectionStrings__Morph=Host=pg;Database=morph;Username=postgres;Password=dev" -e Database__AutoMigrate=true morph-api
docker run -d --name web --network morph -p 8080:8080 morph-web
curl -i localhost:8080/api/health ; curl localhost:8080/version.txt
```

## Base images and Docker Hub

Shared GitHub runners hit Docker Hub's anonymous pull limit (HTTP 429), so no build step pulls from Docker Hub: the web image's node, alpine and nginx-unprivileged bases come from `public.ecr.aws`, the .NET images from `mcr.microsoft.com`, and the workflow's BuildKit from `mirror.gcr.io`. Keep new base images on those registries.
