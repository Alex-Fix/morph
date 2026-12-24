# Licences inside the container images

Date: 2026-12-24 · Status: approved by the owner on 2026-12-24 (all recommended answers) · Issue #256 (follows #245) · Not legal advice

## What it is
Each published image carries a list of its system packages, their licence texts and directions to the source. The web image moves to a smaller base. Site and app do not change.

## Findings (registry images read, nothing built)
- morph-web base has 71 packages (23.1 MB); the `-slim` variant has 21 (5.7 MB), with the same start scripts and BusyBox. Licence texts are mostly missing. `apk upgrade` leaves old package versions in lower layers, so both are distributed.
- morph-api (chiseled Ubuntu) has 11 packages; their copyright files point to common licence texts that are not in the image. Dapper, Dapper.AOT, Npgsql and the .NET runtime have no notices.
- GPL/LGPL need texts and matching source offered from the same place; BusyBox and apk-tools are GPL-2.0 only.

## Options
A. Notices plus links to Alpine/Ubuntu: least work, weak for GPL-2.0-only. **B. Slim base, notices, own source image per release (recommended)**: about 137 MB per release, a new release step. C. Own minimal base: fewest licences, much to maintain. An SBOM alone is not enough.
Source location: **GHCR image `morph-sources:<version>` (recommended)**, or a release asset (needs `contents: write`).

## How it works
1. `web/Dockerfile` uses `nginx-unprivileged:1.30-alpine-slim` (1.29, first planned, is an ended branch).
2. Build scripts write `/usr/share/licenses/morph/PACKAGES.txt` for web (before and after upgrade) and API (from dpkg status).
3. Licence texts committed with address and hash (`web/docker/licences/`, `server/licences/`); .NET notices copied from restored packages; missing common texts added to the API image.
4. Build stops on an unknown package or licence.
5. Source image holds Alpine recipes and sources and Ubuntu source packages for GPL, LGPL and MPL parts, verified by hash; pushed before the app images on a `v*` tag; `SOURCE.txt` and a label point to it.
Anyone using curl, njs or extra nginx modules inside our web image would lose them.

## Privacy and safety
No change to data, CSP or permissions. The build also contacts Alpine source servers and Launchpad. No new workflow permission.

## Docs
`docs/docker-images.md`, README, `web/src/licences/README.md`, `LICENSE`, note in the #245 design. Fix the `web/Dockerfile` comment pointing to a missing README. No translations.

## Testing
Script tests; every package has an entry and text; web image health, proxy, env settings, read-only filesystem; API image as uid 1654; source hashes and completeness, trial with a local registry; size and vulnerability scan.

## Decisions for the owner
1. Smaller web base? (yes)
2. Licence texts inside both images? (yes)
3. Publish a copy of the source of the open-source system parts with each release, about 137 MB? (yes)
4. Keep it next to the images on GitHub as a new public package? (yes)
5. Stop a build on an unknown package? (yes)
6. Make a new release afterwards? (yes, with the one open from #245)
7. Delete old public images 0.1.0 and 0.1.1 after that? Cannot be undone; check nothing runs them. (yes, once the new release works)

## Not built / not verified
No own base, SBOM or signing. Not verified: slim image not built or run; licence names are Alpine's labels; nginx.org package needs; some source addresses; Dapper.AOT in the binary; arm64; whether a lawyer accepts a separate source image as "same place".

## Build split
PR 1: web-developer (slim base, inventory), api-developer (API notices), i18n-docs (docs). PR 2: web-developer (source image, release order). Reviews: code, tester, security. release-ops on "merge"; tag, package visibility and deleting images each need the owner's go-ahead.

## Implementation notes

**PR 1 (built 2026-12-24):** slim web base, lists and texts in both images, the build that stops, tests and docs. How to maintain it: `docs/docker-images.md`, "Licences inside the images".

- Web: `web/docker/packages.sh` runs in a build stage of its own, with the apk database of the base image and the one after `apk upgrade`; `web/docker/licences/packages.txt` is the table of known packages. The licence must be exactly the one in the apk database.
- API: `server/licences/packages.sh` runs in the build stage, because the image has no shell. Ubuntu packages have no licence field, so `ubuntu.txt` has the sha256 of each copyright file; a changed file stops the build until someone has read it. `nuget.txt` lists every NuGet package that the restore brings in, also the ones that only help to build.
- The common texts are copied from the .NET SDK image (also Ubuntu 26.04) to `/usr/share/common-licenses/`, where the copyright files point, so they are not committed.
- Dapper.AOT: its name is in the finished binary, so it is listed as part of it.
- `scripts/check-image-licences.sh` compares a built image with its own package database. The image workflow runs it for both images before anything is published.
- Texts come from fixed commits. Alpine's GitLab refuses scripted downloads, so its files are taken from Alpine's mirror on GitHub. busybox, musl, gettext and tz texts also come from GitHub mirrors.
- `alpine-keys` and `alpine-release` say MIT but publish no text with a copyright line; they get the general MIT wording.
- `SOURCE.txt`, the label for it and the source image are PR 2. Until then `PACKAGES.txt` links to the exact Alpine recipes and Ubuntu source packages.
- The base moved from 1.29 to 1.30: 1.29 gets no more fixes, and nginx (from nginx.org) is not updated by `apk upgrade`, only by the base tag. Move the tag when a branch ends.
- nginx names no source commit in the apk database, so its entry links to the nginx.org source archive and the `nginx/pkg-oss` tag.
- `scripts/check-image-licences.sh` runs on amd64 only.
- Not checked: an arm64 build.

**PR 2 (built 2026-12-24):** the source image, `SOURCE.txt`, the label and the release order. How it works and what to keep: `docs/docker-images.md`, "Source code of the images".

- `scripts/image-sources.mjs` reads the `PACKAGES.txt` of both built images, so there is no second list of packages to keep. 138 MB with the bases of 2026-12-24.
- The image workflow became one job (`images`) instead of one per image: the source image needs both lists, and one builder and its cache make it likely, not certain, that the pushed images are the checked ones (the push steps build again). The pull request checks are renamed with it; neither old name was required by branch protection.
- Recipes come whole (with install scripts, which `sha512sums` does not list) from Alpine's GitHub mirror; source archives from `distfiles.alpinelinux.org`. Ubuntu file hashes come from Launchpad over https; the signature of the `.dsc` is not checked.
- The source image holds the sources in one layer, so the same archive is stored again for each version of a package.
- Limits: the source image covers the system packages only, not `@ffmpeg/core`, Pyodide or the other engines of the web app. Versions replaced inside the nginx base image's own layers are not listed: only the final package database of the base is compared.
- Not done by the build: making the new `morph-sources` package public, the release tag, and deleting 0.1.0 and 0.1.1 (decisions 4, 6 and 7).
- Not checked: a push to a registry and the whole workflow (first runs on the pull request and on the tag), arm64.
