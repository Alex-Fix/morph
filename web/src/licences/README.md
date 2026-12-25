# Third-party licences

The notices Morph serves and how to keep them right. Design: `docs/design/2026-12-23-third-party-licences.md`. This is an engineering note, not legal advice.

These are the parts of the web app. The system packages inside the container images have their own lists (`web/docker/licences/`, `server/licences/`), see `docs/docker-images.md`, "Licences inside the images". Their source is published with each release, see "Source code of the images" there.

| File | What it is |
| --- | --- |
| `components.json` | The list on `/licences`; also what the build check compares the served folders with |
| `texts/` | Official licence files, byte for byte. `sources.json` has the address (fixed commit or tag) and hash of each |
| `site/` | Made by the script and copied to the site as it is: `NOTICE.txt` for each engine folder and `/licences/*.txt` |
| `ffmpeg-source.json` | The exact source of `@ffmpeg/core`: one commit per library, and the archive |
| `../../scripts/licences-data.mjs` | Which text belongs in which notice |

Commands (in `web/`):

- `npm run licences` writes `site/` and `deploy/notices/` again. Commit the result.
- `node scripts/licences.mjs --fetch` first downloads the texts again, after you changed an address in `licences-data.mjs`. Never type or edit a licence text.
- `npm run check:assets` and `npm run build` fail when something is missing or out of date.

## Adding or upgrading an engine, model or font

1. Update `components.json` and, for a new version, the addresses (commits) in `licences-data.mjs`. Look in the project's build recipe for the libraries inside the file; they can change with a version.
2. `node scripts/licences.mjs --fetch`, then delete the folder of the old version from `site/` (the check names it).
3. A library in Morph's own scripts needs nothing, unless its package has no licence file: then the build asks for an entry in `MISSING_TEXTS`. If its package has a third-party notice file (`THIRD-PARTY*`, `NOTICE*`, `*.LICENSE.txt`), the build asks for an entry in `PACKAGE_NOTICES`.
4. **Pre-bundled packages:** some packages publish one file that already contains other libraries. Neither Angular nor the build can see those unless the package has a notice file, so open the file the app imports (look for `node_modules/`, `Copyright`, and packages listed only in its `devDependencies`) and list what is inside in `NESTED` (installed here) or `INLINED` (text downloaded). The build fails when a library in `INLINED` changes its version, because its list must then be read again.

## Source archive of the GPL engine

`npm run source:ffmpeg` makes `dist/ffmpeg-source/morph-ffmpeg-core-<version>-source.tar.xz` (about 40 MB) from the commits in `ffmpeg-source.json`, with a README, the list and the hash of every file inside. It publishes nothing.

A new `@ffmpeg/core` needs a new `ffmpeg-source.json`: take the tag of `ffmpegwasm/ffmpeg.wasm` for that release, read its `Dockerfile`, and resolve every branch and tag to a commit (`git ls-remote`). Compare with the version texts inside `ffmpeg-core.wasm`. `check:assets` fails until the version matches.

### Publishing it (only when the owner says so)

The archive for 0.12.10 was published on 2026-12-25 and `archive.url` points to it, so `/licences/ffmpeg-source.txt` (the "Source code" link on `/licences`) starts with it. For a new version, follow these steps with its number; until then `archive.url` is `null` and the page lists only the commits at the upstream repositories.

1. `npm run source:ffmpeg`. It must report the hash in `ffmpeg-source.json`.
2. Create the release with the archive as an asset. The tag must not start with `v`, because a `v*` tag publishes images:

   ```
   gh release create ffmpeg-core-0.12.10-source --repo Alex-Fix/morph --target main --latest=false \
     --title "Source code of @ffmpeg/core 0.12.10" \
     --notes "Complete source of the FFmpeg WebAssembly core that Morph serves. See README.txt in the archive." \
     dist/ffmpeg-source/morph-ffmpeg-core-0.12.10-source.tar.xz \
     dist/ffmpeg-source/morph-ffmpeg-core-0.12.10-source.tar.xz.sha256
   ```

3. Download it from the release without signing in and compare the hash.
4. Set `archive.url` in `ffmpeg-source.json` to `https://github.com/Alex-Fix/morph/releases/download/ffmpeg-core-0.12.10-source/morph-ffmpeg-core-0.12.10-source.tar.xz`, run `npm run licences`, commit and release Morph. The text page then starts with the archive.
5. Keep the release as long as any site or published image serves that version of the engine, and afterwards for as long as its licence asks.
