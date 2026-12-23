// Pure helpers of scripts/licences.mjs (tested in src/app/pages/licences/licences-build.spec.ts).

const LINE = '-'.repeat(76);
const tidy = (text) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[ \t\f]+$/gm, '').replace(/^\n+|\n+$/g, '');

/** One notice file: what is in the folder, a table of the parts, then every licence text. `load(file)` gives { title, text }. */
export function noticeText(notice, load) {
  const table = notice.parts.map((p) => `${p.name}\n    Licence: ${p.licence}\n    Source:  ${p.source}${p.note ? `\n    ${p.note}` : ''}`).join('\n');
  const texts = notice.parts.flatMap((p) => (p.files ?? []).map((f) => {
    const { title, text } = load(f);
    return `${LINE}\n${p.name} (${title})\n${LINE}\n\n${tidy(text)}\n`;
  }));
  return `${notice.title}\n${'='.repeat(notice.title.length)}\n\n${notice.intro}\n\nParts and licences\n------------------\n\n${table}\n\nThe licence texts follow.\n\n${texts.join('\n')}`;
}

/** The page behind the "Source code" link of the FFmpeg core. It names the archive only when that is published. */
export function sourceText(s) {
  const list = s.parts.map((p) => `${p.name}\n    Version: ${p.ref}\n    Commit:  ${p.commit}\n    Source:  ${p.repo}/tree/${p.commit}\n    Archive: ${p.repo}/archive/${p.commit}.tar.gz`).join('\n');
  const title = `Source code of the video and audio engine (@ffmpeg/core ${s.version})`;
  const archive = s.archive.url ? `Everything below in one archive:\n\n    ${s.archive.url}\n    sha256 ${s.archive.sha256}\n\n` : '';
  return `${title}\n${'='.repeat(title.length)}

ffmpeg-core.wasm and ffmpeg-core.js, which this site serves, are FFmpeg and the
libraries below, compiled to WebAssembly. FFmpeg is configured with --enable-gpl
and is under the GNU GPL, version 2 or later. Each library keeps its own licence.
The licence texts are in NOTICE.txt next to the engine.

${archive}The exact sources
-----------------

${list}

How it is built
---------------

The build recipe is the Dockerfile and the build/ folder of ffmpeg.wasm (the first
entry). "make prd" builds the single-thread core that this site serves. The recipe
compiles with Emscripten 3.1.40 (https://github.com/emscripten-core/emscripten).
It gets x264 and LAME from branches; the commits above were the heads of those
branches in December 2026, and both are older than the release of @ffmpeg/core ${s.version}.
`;
}

const RULE = '-'.repeat(80);
/** The files of a package that hold notices for other people's code. Tests are never bundled. */
export function noticeFiles(files) {
  return files.filter((f) => !/(^|\/)(__tests__|tests?)\//.test(f) && /(third[-_. ]?part(y|ies)[^/]*|notices?(\.(txt|md|html))?|\.LICENSE\.txt)$/i.test(f)).sort();
}

/** The notice files a bundled package has against the ones listed in PACKAGE_NOTICES (`files` is null when the package is not installed). */
export function noticeProblems(name, files, listed) {
  if (!files) return [`${name} is bundled but not in node_modules, so its notices cannot be checked`];
  const have = noticeFiles(files);
  const known = listed.map((n) => n.file);
  return [
    ...have.filter((f) => !known.includes(f)).map((f) => `${name} has ${f}, which is not in the list of libraries; add it to PACKAGE_NOTICES in scripts/licences-data.mjs`),
    ...known.filter((f) => !files.includes(f)).map((f) => `${name} no longer has ${f}; update PACKAGE_NOTICES in scripts/licences-data.mjs`),
  ];
}

/** Names of the packages in Angular's list. */
export const bundledNames = (angular) => [...new Set([...angular.matchAll(/^Package: (\S+)\nLicense: /gm)].map((m) => m[1]))];

/** Angular's list of the bundled packages, with the texts it could not find, the packages it cannot see and the notice files of the packages. Throws when a text is missing. */
export function bundledList(angular, extra, nested, notices = {}) {
  const used = new Set();
  const pending = new Map(Object.entries(notices));
  const withNotices = (name, block) => {
    const list = pending.get(name) ?? [];
    pending.delete(name); // a package can be in the list more than once
    return [block, ...list.map((n) => `${name}: ${n.file}\n${n.note ? `${n.note}\n` : ''}\n${tidy(n.text)}`)].join('\n\n');
  };
  const blocks = angular.split(RULE).map(tidy).filter(Boolean).map((block) => {
    const m = /^Package: (\S+)\nLicense: (.*)$/m.exec(block);
    if (!m) throw new Error(`3rdpartylicenses.txt has an entry without a package: ${block.slice(0, 80)}`);
    const text = tidy(block.slice(m.index + m[0].length));
    const add = extra[m[1]];
    if (text) return withNotices(m[1], `Package: ${m[1]}\nLicense: ${m[2].replaceAll('"', '')}\n\n${text}`);
    if (!add) throw new Error(`${m[1]} has no licence text; add it to MISSING_TEXTS in scripts/licences-data.mjs`);
    used.add(m[1]);
    return withNotices(m[1], `Package: ${m[1]}\nLicense: ${m[2].replaceAll('"', '')}\n${add.note ? `${add.note}\n` : ''}Text from ${add.url}\n\n${tidy(add.text)}`);
  });
  for (const name of Object.keys(extra)) if (!used.has(name)) throw new Error(`${name} is in MISSING_TEXTS but is not bundled without a text any more; remove it`);
  for (const n of nested) blocks.push(withNotices(n.name, `Package: ${n.name}\nLicense: ${n.licence}\nPart of ${n.inside}\n${n.note ? `${n.note}\n` : ''}${n.url ? `Text from ${n.url}\n` : ''}\n${tidy(n.text)}`));
  if (pending.size) throw new Error(`PACKAGE_NOTICES names ${[...pending.keys()].join(', ')}, which is not bundled any more; remove it`);
  const names = [...new Set(blocks.map((b) => /^Package: (\S+)/.exec(b)[1]))].sort();
  const title = 'Libraries inside the code of Morph';
  return `${title}\n${'='.repeat(title.length)}\n\nThese packages are bundled into the scripts of this site. Each keeps its own licence.\nThe engines, models and fonts have their own notices; see /licences.\n\n${names.join('\n')}\n\n${blocks.map((b) => `${RULE}\n${b}\n`).join('\n')}`;
}

/** The list on the /licences page must name the installed versions. */
export function checkComponents(components, version) {
  const problems = [];
  for (const c of components) {
    if (c.package && c.version !== version(c.package)) problems.push(`src/licences/components.json: ${c.id} must have version ${version(c.package)}`);
    if (c.package && !c.text.includes(c.version)) problems.push(`src/licences/components.json: the text address of ${c.id} must contain its version`);
  }
  return problems;
}

/** Files that make a folder an engine, a model or a font. */
const BINARY = /\.(wasm|wasm\.js|so|dll|onnx|pfb|ttf|otf|woff2?|zip|gz|traineddata)$/;
/** Every folder of the build with an engine, model or font needs a notice in it and an entry on the page, and every address on the page must exist. */
export function folderProblems(files, components) {
  const problems = [];
  const have = new Set(files);
  const known = new Set(components.map((c) => c.folder));
  for (const folder of new Set(files.filter((f) => BINARY.test(f)).map((f) => f.split('/').slice(0, -1).slice(0, 2).join('/')))) {
    if (!folder) { problems.push(`${files.filter((f) => BINARY.test(f) && !f.includes('/')).join(', ')}: engines and fonts belong in a versioned folder with a notice`); continue; }
    if (!known.has(folder.split('/')[0])) problems.push(`/${folder}/ is not listed in src/licences/components.json`);
    if (!have.has(`${folder}/NOTICE.txt`) && !have.has(`${folder}/LICENSE.txt`)) problems.push(`/${folder}/ has no NOTICE.txt or LICENSE.txt`);
  }
  for (const c of components) for (const url of [c.text, c.source]) if (url.startsWith('/') && !have.has(url.slice(1))) problems.push(`${c.id}: ${url} is not in the build`);
  if (!have.has('licences/third-party.txt')) problems.push('licences/third-party.txt is not in the build');
  return problems;
}

/** Whether a Liberation font is version 1.x, by the version text in its name table (UTF-16BE or Latin-1). */
export function isLiberation1(font) {
  const says = (text) => font.includes(Buffer.from(text, 'utf16le').swap16()) || font.includes(text);
  return says('Version 1.0') || !says('Version 2.');
}

/** README.txt at the top of the source archive. */
export function archiveReadme(s) {
  const title = `Source code of @ffmpeg/core ${s.version}`;
  const skipped = s.parts.flatMap((p) => (p.skippedSubmodules ?? []).map((m) => `  ${p.dir}/${m}`));
  return `${title}
${'='.repeat(title.length)}

The source of ffmpeg-core.js and ffmpeg-core.wasm (single-thread build), as published in the
npm package @ffmpeg/core ${s.version} and served by the Morph web app: FFmpeg, every library
linked into it, and the scripts that control the build. Morph did not change any of it.

FFmpeg built this way is under the GNU GPL, version 2 or later (ffmpeg/COPYING.GPLv2). Each
library keeps its own licence, in its folder. There is NO WARRANTY; see the licences.

Folders
-------

${s.parts.map((p) => `  ${p.dir.padEnd(12)} ${p.name}, ${p.ref}\n${' '.repeat(15)}${p.repo}\n${' '.repeat(15)}commit ${p.commit}`).join('\n')}

sources.json holds the same list for programs, SHA256SUMS the hash of every file
("sha256sum -c SHA256SUMS").

Building
--------

The recipe is ffmpeg.wasm/Dockerfile with the scripts in ffmpeg.wasm/build. In ffmpeg.wasm/,
"make prd" makes packages/core/dist (it needs Docker with buildx). FFmpeg is configured by
build/ffmpeg.sh with these options from the Dockerfile:

  --enable-gpl --enable-libx264 --enable-libx265 --enable-libvpx --enable-libmp3lame
  --enable-libtheora --enable-libvorbis --enable-libopus --enable-zlib --enable-libwebp
  --enable-libfreetype --enable-libfribidi --enable-libass --enable-libzimg

The Dockerfile fetches each library from GitHub by branch or tag. To build from the folders
here, copy them next to the Dockerfile and replace each line "ADD https://github.com/... /src"
(and the "git clone" of zimg) with "COPY <folder> /src". Morph has not rebuilt the engine from
this archive.

Not included
------------

  The compiler, Emscripten 3.1.40 with its system libraries (Docker image
  emscripten/emsdk:3.1.40, source https://github.com/emscripten-core/emscripten/tree/3.1.40),
  and the Ubuntu packages pkg-config, autoconf, automake, libtool and ragel.
  Test files kept in other repositories:
${skipped.join('\n')}
`;
}
