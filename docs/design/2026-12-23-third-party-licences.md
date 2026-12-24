# Third-party licences

Date: 2026-12-23 · Status: approved by the owner on 2026-12-23 (not yet approved: publishing the source archive, the release, deleting old image tags) · Issue #245

Not legal advice.

## What it is

A Licences page, licence texts served by our own site, a source archive for the GPL engine, and a font swap that removes one GPL component.

## What we found

### ffmpeg core (`@ffmpeg/core` 0.12.10)

- `package.json` says GPL-2.0-or-later. The package has no licence file.
- The binary's own configure line has `--enable-gpl --enable-libx264 --enable-libx265`. FFmpeg's `LICENSE.md` (n5.1.4) says these make the whole build GPL v2+.
- It has no `--enable-nonfree`, so it may be redistributed.
- It also contains LAME (Library GPL 2) and FriBidi (LGPL 2.1), plus permissive libraries: libvpx, Opus, Vorbis, Ogg, Theora, WebP, FreeType, HarfBuzz, libass, zimg, zlib.
- FFmpeg also asks for credit to the Independent JPEG Group (IJG) in the documentation when only executables are shipped.
- Build recipe: tag `v12.15` of `ffmpegwasm/ffmpeg.wasm` (commit `71aa99d3`, "RELEASE: @ffmpeg/core ... v0.12.10").
- The recipe takes x264 from the branch `4-cores` and LAME from `master`. Branches can move, so we should save our own copy of the source.

### PDF fonts (`pdfjs-dist` 6.5.438)

- The four `LiberationSans-*.ttf` files are version 1.07.4 (read from the font files). `LICENSE_LIBERATION` is GPL v2 with exceptions.
- Exception (a) covers documents that embed the font. It does not cover serving the font file itself.
- The ten `Foxit*.pfb` files are BSD-3-Clause (`LICENSE_FOXIT`). The notice must travel with them.
- `angular.json` copies only `*.{pfb,ttf}`, so both licence files are left out.

### What the licences require when a site sends the files to browsers

Sending a file to a browser is distribution. The GNU FAQ says this directly about programs sent to a site's visitors.

| Licence | We must | Now |
|---|---|---|
| GPL v2 s.1, s.3 / GPL v3 s.6(d) (ffmpeg core, Liberation 1.07.4) | Give the licence text, copyright and no-warranty notices, and the complete matching source with build scripts. Add no further restrictions | Nothing served |
| LGPL parts inside ffmpeg | Notice, licence text, source. The GPL source archive also covers this | Nothing served |
| MPL-2.0 s.3.2 (Pyodide; Eigen inside onnxruntime) | Tell people where the source is | Pyodide: done in the repo, not yet live. Eigen: missing |
| Apache-2.0 s.4 (pdf.js, transformers.js, tesseract, OCR data, U-2-Net and Whisper conversions) | Give the licence text, and the NOTICE file if there is one | Missing for users |
| MIT, BSD, ISC | Keep copyright and licence text with copies | Missing for users |
| OFL 1.1 (Liberation 2.1.5) | Keep the licence with the fonts, do not sell them alone | Done in the repo, not yet live |

**Where the source may be.** GPL v2 s.3 speaks of access "from the same place". GPL v3 s.6(d) allows another server if there are clear directions next to the download and it stays up. FFmpeg, x264 and x265 all say "version 2 or later", so we can use the v3 rule for ffmpeg. The Liberation 1.07.4 licence names version 2 only.

**Is linking to upstream enough?** The FAQ allows another site, but we stay responsible for it being available and matching exactly. Because of the moving branches, a link alone is weak.

**Does the GPL reach Morph's own code?** The FAQ allows a GPL program next to a proprietary one if they work "at arm's length".

- For us: the core is an unchanged, separate file. It runs in its own worker, started by an MIT wrapper. Morph sends messages and command-line arguments.
- Against us: the FAQ also says judges decide, and that close data exchange can count as one program.
- So never bundle or patch the core, and describe it as a separate program.

**LICENSE file.** It already says third-party parts keep their own licences. It points to a file users never receive, and it should name the GPL engine.

### Other files we serve

| Component | Licence | Gap |
|---|---|---|
| onnxruntime-web | MIT, plus a long third-party list including Eigen (MPL-2.0) | No notices served. The npm package has no licence file |
| tesseract.js and core | Apache-2.0; Leptonica has its own permissive licence | The worker points to `worker.min.js.LICENSE.txt`, which we do not copy (404) |
| OCR data (tessdata_fast) | Apache-2.0 | No licence text |
| Whisper tiny/base | Original code MIT, Xenova conversions Apache-2.0 | No licence text |
| U-2-Net small | Apache-2.0 | Named in the UI, no licence text |
| jq-wasm | MIT wrapper; jq and Oniguruma have their own notices | Only the wrapper is listed |
| SQLite wasm | Public domain, Apache-2.0 wrapper | Build list only |
| Pyodide, QuickJS, C# engine | MPL/PSF, MIT, MIT | Good `NOTICE.txt` files, not live yet |
| npm code in our bundles | MIT, BSD, ISC, Apache | Build list exists but is not served |
| `dompurify`, `jszip` | Dual | Choose Apache-2.0 and MIT; no copyleft |

- **The build list is incomplete.** It misses everything copied as an asset, and `@huggingface/jinja` and `tokenizers`, which are inside transformers.js. It lists `@ffmpeg/ffmpeg`, `@ffmpeg/util`, `onnxruntime-web`, `onnxruntime-common`, `qrcode-generator` and `@nodable/entities` without licence text.
- **`sharp`/libvips (LGPL)** is a build tool. It is not served.
- **Extension:** no runtime packages, so no obligations found.
- **Container images** (`morph-web` and `morph-api` are public on GHCR): publishing them is also distribution. Old tags still contain the GPL files. The Alpine/nginx and Ubuntu bases have their own licences, which I did not inventory. The API adds Dapper and Npgsql.

## Options considered

| Option | For | Against |
|---|---|---|
| **A. Keep ffmpeg and comply; swap the fonts (recommended)** | No feature is lost. No new dependency. Fixes all notices | We keep a source archive for each core version. The "separate program" question stays |
| B. Our own LGPL ffmpeg build | Removes x264/x265 and the GPL question for ffmpeg | Still needs notices and source. We lose `libx264`, used for MP4 in Convert and exact Trim. We must maintain a wasm build |
| C. Browser codecs (WebCodecs with Mediabunny, MPL-2.0) | Small and probably faster | Codec support differs by browser. New dependency. A rewrite of video and audio. ffmpeg may still be needed as fallback |
| D. Notices only, linking upstream for source | Least work | Depends on moving branches and other people's servers |
| E. Remove ffmpeg | No GPL engine | Removes video tools and most audio conversion |

For B, OpenH264 (BSD) could replace x264, but quality, size and patent position are unchecked. I found no ready-made LGPL drop-in on npm in a short search.

| Font option | For | Against |
|---|---|---|
| **F1. Use our OFL Liberation Sans 2.1.5 (recommended)** | Same file names, already in the repo, no GPL | About 1.08 MB more in total (0.57 to 1.65 MB), loaded only when needed. Small rendering differences are possible |
| F2. Keep 1.07.4, add licence and source | No visual change | Another source archive. GPL v2 only, so stricter on where the source sits |
| F3. Remove the standard fonts | Smallest | PDFs without embedded fonts may look wrong |
| F4. Wait for pdf.js | Upstream replaced these fonts on 2026-11-03 | Not in the latest release (6.5.438, 2026-11-01). No known date |

## UI

- New page `/licences`, linked in the menu footer next to Privacy. No mockup needed: it uses the Privacy page's layout.
- Copy: "Morph uses software made by others. Each part keeps its own licence."
- First block: "Video and audio conversion uses FFmpeg, a separate program under the GNU GPL, version 2 or later. It comes with no warranty. You may copy, change and share it under that licence." Links: "Licence text", "Source code".
- Then a list: name, version, licence, link to text, link to source.
- The Video and Audio pages get one hint line with "Licences and source", as the Python page has.
- Licence texts stay in English.

## How it works

1. **Notices.** A build script writes `/licences/third-party.txt` from the Angular list plus a checked-in file for assets, models and nested packages. The build fails if a served engine, model or font folder has no entry.
2. **Next to the files.** `NOTICE.txt` goes into the ffmpeg, pdf-fonts, ort, ocr and jq folders. Models and OCR data are fetched outside the Angular build, so the fetch scripts or the image must add theirs.
3. **ffmpeg source.** One archive with FFmpeg n5.1.4, every linked library at a fixed commit, and the ffmpeg.wasm recipe at `71aa99d3`. It includes checksums and a README with the configure line. Publish it as a GitHub release asset in this repo and link it from the notice.
4. **Fonts.** `angular.json` takes `*.pfb` from `pdfjs-dist` and `LiberationSans-*.ttf` from `public/fonts/liberation-2.1.5`, with both licence files.
5. **Cache and versions.** These folders are cached as immutable for a year. The font folder needs a new name (for example `6.5.438-liberation-2.1.5`), so old and new app versions do not mix. New `NOTICE.txt` files are new URLs, so the other folders keep their names.
6. **Upgrades.** `check:assets` fails if the ffmpeg core version has no matching source archive entry. `@ffmpeg/core` 0.13.0 (2026-12-21) is also GPL and needs its own archive.

## Privacy and safety

- No upload, storage, permission, statistics or CSP change. No new dependency.
- Self-hosting: engines and notices stay on our origin. The source archive would be an ordinary link to GitHub, not something the app loads.

## Languages and docs to update

- Page text in all 9 languages, plus SEO text for the new route.
- README, `LICENSE`, `docs/docker-images.md`, `deploy/README.md`.
- Correct `2026-12-22-code-editor.md`: it says MIT notices are collected automatically, but the file is never served.
- Privacy page and store text: no change.

## Testing plan

- Build check: every served engine folder has a notice; no Liberation 1.x file is in the output.
- Image test: `/licences/third-party.txt` and each `NOTICE.txt` return 200 as text.
- PDFs without embedded Helvetica, in 4 styles: compare rendering before and after, including Polish and Ukrainian text.
- Offline: PDF fonts still work after the service worker updates.
- Source archive: checksums match. Ideally, one rebuild from it.

## Decisions for the owner

1. Keep the GPL ffmpeg core and meet its terms (option A)? (yes/no, recommended: **yes**)
2. Publish our own source archive as a GitHub release asset, kept as long as we serve that version? (yes/no, recommended: **yes**)
3. Replace the GPL PDF fonts with Liberation 2.1.5 (F1)? (yes/no, recommended: **yes**)
4. Add the `/licences` page and the hint on Video and Audio? (yes/no, recommended: **yes**)
5. Name the GPL engine in `LICENSE` and say your restrictions do not apply to it? (yes/no, recommended: **yes**)
6. Release this soon as its own version, because the live site lacks notices now? (yes/no, recommended: **yes**)
7. After that release, delete the old public `morph-web` image tags? (yes/no, recommended: **yes**, if nobody needs them for rollback)
8. Open a Backlog ticket for the licences inside the container base images? (yes/no, recommended: **yes**)
9. Ask a lawyer about the "separate program" question and H.264/H.265/AAC patents before any paid use of Morph? (yes/no, recommended: **yes**)

## Implementation notes

Built on 2026-12-23. How to maintain it: `web/src/licences/README.md`.

- **Decisions 1, 3, 4 and 5** are built as recommended. Decision 8 is ticket #256; its design is `2026-12-24-image-licences.md`.
- **Decision 2 is half done.** `npm run source:ffmpeg` makes the archive (40 MB) and its hash is in `web/src/licences/ffmpeg-source.json`, but nothing is published and `archive.url` is `null`. Until it is, "Source code" opens `/licences/ffmpeg-source.txt`, which links each upstream repository at a fixed commit. That is the weaker way described under "Is linking to upstream enough?".
- **Decisions 6, 7 and 9** are open for the owner.
- The notices are generated once and committed, not made in each build; `npm run check:assets` fails when they are out of date. Only `/licences/third-party.txt` and `/licences/csharp.txt` are written by `npm run build`. The development site shows a short placeholder for these two.
- `/licences/third-party.txt` also has the notice files that packages bring themselves (prettier, tesseract.js, tslib) and the 30 packages that are already inside the published file of `@pdf-lib/fontkit`. That list was made by reading the file; brotli.js and dfa publish no licence text, and their entries say which text is used instead. The build fails for a notice file that is not included.
- The FFmpeg notice has the texts of GPL version 2 and version 3, because the licence is "version 2 or later".
- The image workflow starts the web image and checks the notices with `web/docker/check-notices.sh`, before a release is published.
- SQLite also got a `NOTICE.txt`.
- nginx sends the notices next to the engines with `no-cache`, so a correction reaches people although the engine folders are immutable. The notices in `/models/` and `/ocr-lang/` keep the one-year cache; the page links to copies in `/licences/`.
- Rendering with Liberation 2.1.5 was compared in the PDF tool with a PDF that names Helvetica in four styles without embedding it (Latin, Polish and Cyrillic letters): no visible difference to 1.07.4. It also works offline.
- The engine was not rebuilt from the archive.

## Not built

- An LGPL ffmpeg build or a WebCodecs converter.
- Any change to what the video and audio tools can do.

## Not verified

- Whether a court would see Morph and ffmpeg as separate programs.
- That the npm binary was built from exactly the `v12.15` recipe. The tag, version and configure options match; I did not rebuild it. The branch commits used that day are inferred from the branches' last commit dates.
- The full onnxruntime notice list, and the exact contents of the Leptonica and Oniguruma notices.
- Contents of the published container images; I read the Dockerfiles only.
- `3rdpartylicenses.txt` was read from this morning's local build, which may predate the latest merges. `@pdf-lib/fontkit` was not in it.
- gnu.org was unreachable. I read the GPL v2 text from the copy in `pdfjs-dist`, GPL v3 s.6 from FFmpeg's repository, and the FAQ from the Internet Archive.
