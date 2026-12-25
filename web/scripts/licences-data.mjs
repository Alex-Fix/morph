// What scripts/licences.mjs puts into the notices. Licence texts are never typed here: each one is a file of an installed package
// (`node_modules/...`), a file of this folder's own assets, or a file of src/licences/texts, downloaded from the address in TEXTS.
const GH = 'https://raw.githubusercontent.com';
const FF = `${GH}/ffmpegwasm`;
const ORT = `${GH}/microsoft/onnxruntime/8d85527a010e294a26b274749f74294b2a32cec5`;
const EM = `${GH}/emscripten-core/emscripten/3.1.40`;

/** File in src/licences/texts -> the official file it is a byte-for-byte copy of (always a fixed commit or release tag). */
export const TEXTS = {
  'ffmpeg-LICENSE.md': `${GH}/FFmpeg/FFmpeg/4729204c17f756e186d622060088371d10b34f7e/LICENSE.md`,
  'ffmpeg-COPYING.GPLv2.txt': `${GH}/FFmpeg/FFmpeg/4729204c17f756e186d622060088371d10b34f7e/COPYING.GPLv2`,
  'ffmpeg-COPYING.GPLv3.txt': `${GH}/FFmpeg/FFmpeg/4729204c17f756e186d622060088371d10b34f7e/COPYING.GPLv3`,
  'ffmpeg-COPYING.LGPLv2.1.txt': `${GH}/FFmpeg/FFmpeg/4729204c17f756e186d622060088371d10b34f7e/COPYING.LGPLv2.1`,
  'ffmpeg.wasm-LICENSE.txt': `${FF}/ffmpeg.wasm/71aa99d37c02a7b4c435275ca9ef50e612f6efa1/LICENSE`,
  'lame-COPYING.txt': `${FF}/lame/2badea1974ae36cb8312afe99cff1e6b3b5decee/COPYING`,
  'libvpx-LICENSE.txt': `${FF}/libvpx/10b9492dcf05b652e2e4b370e205bd605d421972/LICENSE`,
  'libvpx-PATENTS.txt': `${FF}/libvpx/10b9492dcf05b652e2e4b370e205bd605d421972/PATENTS`,
  'libyuv-LICENSE.txt': `${FF}/libvpx/10b9492dcf05b652e2e4b370e205bd605d421972/third_party/libyuv/LICENSE`,
  'ogg-COPYING.txt': `${FF}/Ogg/bada45718453ac27b56773ae663f7e65112f6a6e/COPYING`,
  'theora-COPYING.txt': `${FF}/theora/7ffd8b2ecfc2d93ae5e16028e7528e609266bfbf/COPYING`,
  'theora-LICENSE.txt': `${FF}/theora/7ffd8b2ecfc2d93ae5e16028e7528e609266bfbf/LICENSE`,
  'opus-COPYING.txt': `${FF}/opus/e85ed7726db5d677c9c0677298ea0cb9c65bdd23/COPYING`,
  'vorbis-COPYING.txt': `${FF}/vorbis/7798164043197d7e33f02de4353ce2aa5b248225/COPYING`,
  'zlib-1.2.11-README.txt': `${FF}/zlib/cacf7f1d4e3d44d871b605da3b647f07d718623f/README`,
  'libwebp-1.3.2-COPYING.txt': `${FF}/libwebp/ca332209cb5567c9b249c86788cb2dbf8847e760/COPYING`,
  'libwebp-1.3.2-PATENTS.txt': `${FF}/libwebp/ca332209cb5567c9b249c86788cb2dbf8847e760/PATENTS`,
  'freetype-LICENSE.txt': `${FF}/freetype2/6a2b3e4007e794bfc6c91030d0ed987f925164a8/docs/LICENSE.TXT`,
  'harfbuzz-COPYING.txt': `${GH}/harfbuzz/harfbuzz/4a1d891c6317d2c83e5f3c2607ec5f5ccedffcde/COPYING`,
  'libass-COPYING.txt': `${GH}/libass/libass/d149636f502f5774ae1a8fb4c554b122674393b2/COPYING`,
  'zimg-COPYING.txt': `${GH}/sekrit-twc/zimg/e5b0de6bebbcbc66732ed5afaafef6b2c7dfef87/COPYING`,
  'emscripten-LICENSE.txt': `${EM}/LICENSE`,
  'musl-COPYRIGHT.txt': `${EM}/system/lib/libc/musl/COPYRIGHT`,
  'onnxruntime-LICENSE.txt': `${ORT}/LICENSE`,
  'onnxruntime-ThirdPartyNotices.txt': `${ORT}/ThirdPartyNotices.txt`,
  'mpl-2.0.txt': `${GH}/eigen-mirror/eigen/1d8b82b0740839c0de7f1242a3585e3390ff5f33/COPYING.MPL2`,
  'tesseract-LICENSE.txt': `${GH}/Balearica/tesseract/2a9c1c49c360462733c386d2a44fcd22c4e21411/LICENSE`,
  'leptonica-license.txt': `${GH}/DanBloomberg/leptonica/4af068b56a9674da915debea4ed7e1b9885b17e8/leptonica-license.txt`,
  'libjpeg-README.txt': `${GH}/LuaDist/libjpeg/6c0fcb8ddee365e7abc4d332662b06900612e923/README`,
  'giflib-COPYING.txt': `${GH}/mirrorer/giflib/fa37672085ce4b3d62c51627ab3c8cf2dda8009a/COPYING`,
  'libpng-LICENSE.txt': `${GH}/glennrp/libpng/a37d4836519517bdce6cb9d956092321eca3e73b/LICENSE`,
  'libtiff-COPYRIGHT.txt': 'https://gitlab.com/libtiff/libtiff/-/raw/b51bb157123264e26d34c09cc673d213aea61fc7/COPYRIGHT',
  'libwebp-ocr-COPYING.txt': `${GH}/webmproject/libwebp/20ef03ee351d4ff03fc5ff3ec4804a879d1b9d5c/COPYING`,
  'libwebp-ocr-PATENTS.txt': `${GH}/webmproject/libwebp/20ef03ee351d4ff03fc5ff3ec4804a879d1b9d5c/PATENTS`,
  'openlibm-LICENSE.md': `${GH}/JuliaMath/openlibm/ae2d91698508701c83cab83714d42a1146dccf85/LICENSE.md`,
  'zlib-ocr-README.txt': `${GH}/madler/zlib/21767c654d31d2dccdde4330529775c6c5fd5389/README`,
  'tessdata_fast-LICENSE.txt': `${GH}/tesseract-ocr/tessdata_fast/87416418657359cb625c412a48b6e1d6d41c29bd/LICENSE`,
  'jq-COPYING.txt': `${GH}/jqlang/jq/jq-1.8.2/COPYING`,
  'oniguruma-COPYING.txt': `${GH}/kkos/oniguruma/4ef89209a239c1aea328cf13c05a2807e5c146d1/COPYING`,
  'whisper-LICENSE.txt': `${GH}/openai/whisper/6e3be77e1a105e59086e3e21ff5f609fd6fa89a5/LICENSE`,
  'u2net-LICENSE.txt': `${GH}/xuebinqin/U-2-Net/89d9a2e60d4e114de742feb17ea62445f1c9f4e5/LICENSE`,
  'transkun-LICENSE.txt': 'https://github.com/Alex-Fix/morph/releases/download/piano-models-1/LICENSE-transkun.txt',
  'beat-this-LICENSE.txt': 'https://github.com/Alex-Fix/morph/releases/download/piano-models-1/LICENSE-beat-this.txt',
  'salamander-LICENSE.txt': `${GH}/sfzinstruments/SalamanderGrandPiano/3382bf9496bba2486f5ab0de55a264d1dfc38404/LICENSE`,
  'swift-f0-LICENSE.txt': `${GH}/lars76/swift-f0/9495fd31a532c28aa799fb24b93df77dd8bd7d31/LICENSE`,
  'qrcode-generator-LICENSE.txt': `${GH}/kazuhikoarase/qrcode-generator/js2.0.4/LICENSE`,
  'nodable-LICENSE.txt': `${GH}/nodable/val-parsers/4fe544c219e52cb6e302c43a88824a8333babe3e/LICENSE`,
  'fontkit-LICENSE.txt': `${GH}/foliojs/fontkit/d65a577ea30bfce9ce84dc8045860b2abbc1968b/LICENSE`,
  // Packages inside @pdf-lib/fontkit (see INLINED).
  'inlined-base64-js-LICENSE.txt': `${GH}/beatgammit/base64-js/08a344d6ca13772acc42df2515312ceac75b5456/LICENSE`,
  'inlined-ieee754-LICENSE.txt': `${GH}/feross/ieee754/4971f0e802c2cbdfad7791bd223c53e37b4ebb85/LICENSE`,
  'inlined-buffer-LICENSE.txt': `${GH}/feross/buffer/d7b15a178294ebc85368aac87b0831dc48d6fba8/LICENSE`,
  'inlined-process-es6-LICENSE.txt': `${GH}/calvinmetcalf/node-process-es6/6c218e5f68b918226380abec10c08587f240503e/LICENSE`,
  'inlined-browser-process-hrtime-LICENSE.txt': `${GH}/kumavis/browser-process-hrtime/38920d3d06ddecf0ad1b51f0f6872db946e3c035/LICENSE`,
  'inlined-readable-stream-LICENSE.txt': `${GH}/nodejs/readable-stream/2eb8861e029107b7e079e22c826835cad6ae7854/LICENSE`,
  'inlined-string_decoder-LICENSE.txt': `${GH}/nodejs/string_decoder/18c7f89c894ced5f610505bb006dfde9a3d1ac5e/LICENSE`,
  'inlined-safer-buffer-LICENSE.txt': `${GH}/ChALkeR/safer-buffer/e8ac214944eda30e1e6c6b7d7e7f6a21cf7dce7c/LICENSE`,
  'inlined-iconv-lite-LICENSE.txt': `${GH}/ashtuchkin/iconv-lite/efbbb0937ca8dda1c14e0b69958b9d6f20771f7a/LICENSE`,
  'inlined-restructure-LICENSE.txt': `${GH}/foliojs/restructure/a2b2a99bce6e5fab926e10131d1aa4047fa32070/LICENSE`,
  'inlined-unicode-properties-LICENSE.txt': `${GH}/Hopding/unicode-properties/6d5bf7baeb9ab501706fac329058d7f75a323e55/LICENSE`,
  'inlined-unicode-trie-LICENSE.txt': `${GH}/foliojs/unicode-trie/d4258aebce993f434a3af53a7367514f5ae2f2bb/LICENSE`,
  'inlined-tiny-inflate-LICENSE.txt': `${GH}/foliojs/tiny-inflate/f4999b9c77263a97eb3a6942be247ece85a3d457/LICENSE`,
  'inlined-base64-arraybuffer-LICENSE.txt': `${GH}/niklasvh/base64-arraybuffer/5339d8f0abed59c893e87116a785bf52acdc17aa/LICENSE`,
  'inlined-clone-LICENSE.txt': `${GH}/pvorb/clone/3095b1b4182ea1babc453b3a46924754831b66bf/LICENSE`,
  'inlined-deep-equal-LICENSE.txt': `${GH}/inspect-js/node-deep-equal/7f21ce5ca6ac3d62f183071a12f58b9fd010bd34/LICENSE`,
  'inlined-is-arguments-LICENSE.txt': `${GH}/inspect-js/is-arguments/0f6224b1b5f77362a186b8d3a7d7b767e704e67e/LICENSE`,
  'inlined-is-regex-LICENSE.txt': `${GH}/inspect-js/is-regex/840278ad33eb09c12a47d819b86274287b3144d5/LICENSE`,
  'inlined-is-date-object-LICENSE.txt': `${GH}/inspect-js/is-date-object/e7e895d71f6820547627ce21a719632c17f3700f/LICENSE`,
  'inlined-object-is-LICENSE.txt': `${GH}/es-shims/object-is/f320ccf74845a3d4a7da7b03153c60c28955eb57/LICENSE`,
  'inlined-object-keys-LICENSE.txt': `${GH}/ljharb/object-keys/ba2c1989270c7de969aa8498fc3b7c8e677806f3/LICENSE`,
  'inlined-define-properties-LICENSE.txt': `${GH}/ljharb/define-properties/e5478e3d2880b90a97daa62d76abed34d91154dd/LICENSE`,
  'inlined-function-bind-LICENSE.txt': `${GH}/Raynos/function-bind/1213f807066d1cb8d39a0592d5118f4b1f03de4a/LICENSE`,
  'inlined-has-symbols-LICENSE.txt': `${GH}/inspect-js/has-symbols/132fe9ce5c2e443e0570606d4568a242eb86b5f5/LICENSE`,
  'inlined-es-abstract-LICENSE.txt': `${GH}/ljharb/es-abstract/3641bbb4196ad6bc31d443bd2fbdb81c61fb664e/LICENSE`,
  'inlined-regexp.prototype.flags-LICENSE.txt': `${GH}/es-shims/RegExp.prototype.flags/f1b1ec0c2e036840204766ecbc8a3a1ff095f163/LICENSE`,
  'inlined-lodash-LICENSE.txt': `${GH}/lodash/lodash/ddfd9b11a0126db2302cb70ec9973b66baec0975/LICENSE`,
  'inlined-babel-helpers-LICENSE.txt': `${GH}/babel/babel/b0350e5b1e86bd2d53b4a25705e39eb380ec65a2/LICENSE`,
  'inlined-brotli-LICENSE.txt': `${GH}/google/brotli/7f7a2fb48cec63c0459ec6b6e7260810bfb01819/LICENSE`,
  // Packages inside opensheetmusicdisplay (see INLINED).
  'inlined-vexflow-LICENSE.txt': `${GH}/0xfe/vexflow/430f607053f7caa24cb96feac722c1b5fb821b06/LICENSE`,
  'inlined-loglevel-LICENSE.txt': `${GH}/pimterry/loglevel/40d10ef1917710afcc70b5f2115bb336ab4b0580/LICENSE-MIT`,
  'inlined-typescript-collections-LICENSE.txt': `${GH}/basarat/typescript-collections/95c802489ea02f68bf8c7def7cde22b53fa47946/LICENSE`,
  'inlined-jszip-LICENSE.txt': `${GH}/Stuk/jszip/020fa3384c994f923123141bbeebae0c3a44dd0d/LICENSE.markdown`,
  'inlined-pako-LICENSE.txt': `${GH}/nodeca/pako/a718e4f6e5ce87b0964d8f84541d92a23263365b/LICENSE`,
  'inlined-lie-LICENSE.txt': `${GH}/calvinmetcalf/lie/fa42cdf72817a963186538d8f8a32c8c1dea6e14/license.md`,
  'inlined-immediate-LICENSE.txt': `${GH}/calvinmetcalf/immediate/cba16a641397af7071dda0d7aee8b06c89a9926d/LICENSE.txt`,
  'inlined-setimmediate-LICENSE.txt': `${GH}/YuzuJS/setImmediate/f1ccbfdf09cb93aadf77c4aa749ea554503b9234/LICENSE.txt`,
};

/** npm packages in the app's own bundles whose package has no licence file (Angular lists them without a text). */
export const MISSING_TEXTS = {
  '@ffmpeg/ffmpeg': { text: 'ffmpeg.wasm-LICENSE.txt' },
  '@ffmpeg/util': { text: 'ffmpeg.wasm-LICENSE.txt' },
  'onnxruntime-web': { text: 'onnxruntime-LICENSE.txt' },
  'onnxruntime-common': { text: 'onnxruntime-LICENSE.txt' },
  'qrcode-generator': { text: 'qrcode-generator-LICENSE.txt' },
  '@nodable/entities': { text: 'nodable-LICENSE.txt' },
  '@pdf-lib/fontkit': { text: 'fontkit-LICENSE.txt', note: 'A fork of fontkit. Its own repository has no licence file; this is the text of the original project.' },
};
/** Packages that are inside another package's bundle, so Angular does not see them. */
export const NESTED = [
  { name: '@huggingface/jinja', inside: '@huggingface/transformers' },
  { name: '@huggingface/tokenizers', inside: '@huggingface/transformers' },
];
/**
 * Packages a library's published file already contains, so neither Angular nor node_modules shows them. Found by reading that file.
 * The build fails when the library has another version: read the new file and update the list (src/licences/README.md).
 */
export const INLINED = {
  '@pdf-lib/fontkit': { version: '1.1.1', packages: [
    { name: 'base64-js', licence: 'MIT', text: 'inlined-base64-js-LICENSE.txt' },
    { name: 'ieee754', licence: 'BSD-3-Clause', text: 'inlined-ieee754-LICENSE.txt' },
    { name: 'buffer', licence: 'MIT', text: 'inlined-buffer-LICENSE.txt' },
    { name: 'process-es6', licence: 'MIT', text: 'inlined-process-es6-LICENSE.txt', note: 'The process shim of rollup-plugin-node-globals and rollup-plugin-node-builtins.' },
    { name: 'browser-process-hrtime', licence: 'BSD-2-Clause', text: 'inlined-browser-process-hrtime-LICENSE.txt' },
    { name: 'readable-stream', licence: 'MIT', text: 'inlined-readable-stream-LICENSE.txt', note: 'Also covers the other ports of Node.js modules (events, util, inherits) from rollup-plugin-node-builtins.' },
    { name: 'string_decoder', licence: 'MIT', text: 'inlined-string_decoder-LICENSE.txt' },
    { name: 'safer-buffer', licence: 'MIT', text: 'inlined-safer-buffer-LICENSE.txt' },
    { name: 'iconv-lite', licence: 'MIT', text: 'inlined-iconv-lite-LICENSE.txt' },
    { name: 'restructure', licence: 'MIT', text: 'inlined-restructure-LICENSE.txt', note: 'Used through the fork @pdf-lib/restructure, which has no licence file; this is the text of the original project.' },
    { name: 'unicode-properties', licence: 'MIT', text: 'inlined-unicode-properties-LICENSE.txt', note: 'Used through the fork @pdf-lib/unicode-properties.' },
    { name: 'unicode-trie', licence: 'MIT', text: 'inlined-unicode-trie-LICENSE.txt' },
    { name: 'tiny-inflate', licence: 'MIT', text: 'inlined-tiny-inflate-LICENSE.txt' },
    { name: 'base64-arraybuffer', licence: 'MIT', text: 'inlined-base64-arraybuffer-LICENSE.txt' },
    { name: 'clone', licence: 'MIT', text: 'inlined-clone-LICENSE.txt' },
    { name: 'deep-equal', licence: 'MIT', text: 'inlined-deep-equal-LICENSE.txt' },
    { name: 'is-arguments', licence: 'MIT', text: 'inlined-is-arguments-LICENSE.txt' },
    { name: 'is-regex', licence: 'MIT', text: 'inlined-is-regex-LICENSE.txt' },
    { name: 'is-date-object', licence: 'MIT', text: 'inlined-is-date-object-LICENSE.txt' },
    { name: 'object-is', licence: 'MIT', text: 'inlined-object-is-LICENSE.txt' },
    { name: 'object-keys', licence: 'MIT', text: 'inlined-object-keys-LICENSE.txt' },
    { name: 'define-properties', licence: 'MIT', text: 'inlined-define-properties-LICENSE.txt' },
    { name: 'function-bind', licence: 'MIT', text: 'inlined-function-bind-LICENSE.txt' },
    { name: 'has-symbols', licence: 'MIT', text: 'inlined-has-symbols-LICENSE.txt' },
    { name: 'es-abstract', licence: 'MIT', text: 'inlined-es-abstract-LICENSE.txt' },
    { name: 'regexp.prototype.flags', licence: 'MIT', text: 'inlined-regexp.prototype.flags-LICENSE.txt' },
    { name: 'lodash', licence: 'MIT', text: 'inlined-lodash-LICENSE.txt', note: 'es-abstract contains a function adapted from it.' },
    { name: '@babel/helpers', licence: 'MIT', text: 'inlined-babel-helpers-LICENSE.txt', note: 'Helper functions that Babel adds to the code it compiles.' },
    { name: 'brotli', licence: 'MIT AND Apache-2.0', text: 'inlined-brotli-LICENSE.txt', note: 'brotli.js, used through the fork @pdf-lib/brotli. Both say MIT but publish no licence text. The decoder is a port of Brotli, Copyright 2013 Google Inc., under the Apache License 2.0; this is the text from that project.' },
    { name: 'dfa', licence: 'MIT', text: 'inlined-tiny-inflate-LICENSE.txt', note: 'The package says MIT but publishes no licence text. This is the text its author, Devon Govett, uses for tiny-inflate.' },
  ] },
  opensheetmusicdisplay: { version: '3.0.0', packages: [
    { name: 'vexflow', licence: 'MIT', text: 'inlined-vexflow-LICENSE.txt', note: 'Version 1.2.93 with changes by OpenSheetMusicDisplay, some taken from VexFlow 4. Its music glyphs come from the Gonville font, whose file says "No copyright is claimed on this font file."' },
    { name: 'loglevel', licence: 'MIT', text: 'inlined-loglevel-LICENSE.txt' },
    { name: 'typescript-collections', licence: 'MIT', text: 'inlined-typescript-collections-LICENSE.txt' },
    { name: 'jszip', licence: 'MIT or GPL-3.0', text: 'inlined-jszip-LICENSE.txt', note: 'Used here under the MIT licence.' },
    { name: 'pako', licence: 'MIT', text: 'inlined-pako-LICENSE.txt', note: 'Part of jszip.' },
    { name: 'zlib', licence: 'Zlib', text: 'zlib-1.2.11-README.txt', note: 'pako is a port of it.' },
    { name: 'lie', licence: 'MIT', text: 'inlined-lie-LICENSE.txt', note: 'Part of jszip.' },
    { name: 'immediate', licence: 'MIT', text: 'inlined-immediate-LICENSE.txt', note: 'Part of jszip.' },
    { name: 'setimmediate', licence: 'MIT', text: 'inlined-setimmediate-LICENSE.txt', note: 'Part of jszip.' },
  ] },
};
/** Third-party notice files of the bundled packages, added to the package's entry. The build fails when a package has one that is not listed. */
export const PACKAGE_NOTICES = {
  opensheetmusicdisplay: [{ file: 'build/opensheetmusicdisplay.min.js.LICENSE.txt', note: 'For the pre-built file of the package.' }],
  prettier: [{ file: 'THIRD-PARTY-NOTICES.md', note: 'This list is for the whole prettier package. It covers more than Morph ships.' }],
  'tesseract.js': [
    { file: 'dist/tesseract.min.js.LICENSE.txt', note: 'For the pre-built file of the package.' },
    { file: 'dist/worker.min.js.LICENSE.txt', note: 'For the worker that Morph serves with the OCR engine.' },
  ],
  tslib: [{ file: 'CopyrightNotice.txt' }],
};

const unchanged = 'Nothing in this folder was changed by Morph. The files are copied byte for byte.';
const runtime = [
  { name: 'Emscripten', licence: 'MIT or NCSA', source: 'https://github.com/emscripten-core/emscripten', files: ['emscripten-LICENSE.txt'] },
  { name: 'musl (C library of Emscripten)', licence: 'MIT', source: 'https://github.com/emscripten-core/emscripten', files: ['musl-COPYRIGHT.txt'] },
];

/** The notices. `out` is relative to src/licences/site (or to the repository root with "repo:"). */
export function notices(v, ffmpeg) {
  const part = (dir) => { const p = ffmpeg.parts.find((x) => x.dir === dir); return { name: `${p.name.replace(/ \(.*/, '')} ${p.ref}`, licence: p.licence, source: `${p.repo}/tree/${p.commit}` }; };
  return [
    {
      out: [`ffmpeg/${v('@ffmpeg/core')}-${v('@ffmpeg/ffmpeg')}/NOTICE.txt`],
      title: 'Video and audio engine files served from this folder',
      intro: `ffmpeg-core.js and ffmpeg-core.wasm are the unmodified files of the npm package
@ffmpeg/core ${v('@ffmpeg/core')} (https://www.npmjs.com/package/@ffmpeg/core). They are FFmpeg,
compiled to WebAssembly together with the libraries listed below.

FFmpeg as built here is free software: you can redistribute it and/or modify it
under the terms of the GNU General Public License as published by the Free
Software Foundation; either version 2 of the License, or (at your option) any
later version. You may use either version: the texts of version 2 and version 3 are
both below. It is distributed WITHOUT ANY WARRANTY; without even the implied
warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence
texts below for details. The terms of the Morph web app do not restrict what this
licence allows you to do with these files.

Source code: /licences/ffmpeg-source.txt on this site lists the exact source of
FFmpeg and of every library in the file, with the build recipe.

It is a separate program. Morph starts it in its own Web Worker and passes it
command-line arguments and files.

This software is based in part on the work of the Independent JPEG Group.

The files in worker/ are the unmodified loader of the npm package
@ffmpeg/ffmpeg ${v('@ffmpeg/ffmpeg')} (MIT, see "ffmpeg.wasm").

${unchanged}`,
      parts: [
        { ...part('ffmpeg'), files: ['ffmpeg-LICENSE.md', 'ffmpeg-COPYING.GPLv2.txt', 'ffmpeg-COPYING.GPLv3.txt'] },
        { ...part('x264'), note: 'Copyright (C) 2003-2022 x264 project. GNU GPL version 2 or later; both texts are above.' },
        { ...part('x265'), note: 'Copyright 2013-2018 (c) Multicoreware, Inc. GNU GPL version 2 or later; both texts are above.' },
        { ...part('lame'), files: ['lame-COPYING.txt'] },
        { ...part('fribidi'), files: ['ffmpeg-COPYING.LGPLv2.1.txt'] },
        { ...part('freetype2'), note: 'Used here under the GNU GPL (the second of its two licences).', files: ['freetype-LICENSE.txt'] },
        { ...part('libvpx'), files: ['libvpx-LICENSE.txt', 'libvpx-PATENTS.txt', 'libyuv-LICENSE.txt'] },
        { ...part('ogg'), files: ['ogg-COPYING.txt'] },
        { ...part('theora'), files: ['theora-COPYING.txt', 'theora-LICENSE.txt'] },
        { ...part('vorbis'), files: ['vorbis-COPYING.txt'] },
        { ...part('opus'), files: ['opus-COPYING.txt'] },
        { ...part('libwebp'), files: ['libwebp-1.3.2-COPYING.txt', 'libwebp-1.3.2-PATENTS.txt'] },
        { ...part('harfbuzz'), files: ['harfbuzz-COPYING.txt'] },
        { ...part('libass'), files: ['libass-COPYING.txt'] },
        { ...part('zimg'), files: ['zimg-COPYING.txt'] },
        { ...part('zlib'), files: ['zlib-1.2.11-README.txt'] },
        { ...part('ffmpeg.wasm'), files: ['ffmpeg.wasm-LICENSE.txt'] },
        ...runtime,
      ],
    },
    {
      out: [`ort/${v('onnxruntime-web')}/NOTICE.txt`],
      title: 'Speech and picture model runtime served from this folder',
      intro: `The files are from the npm package onnxruntime-web ${v('onnxruntime-web')}
(https://www.npmjs.com/package/onnxruntime-web).

${unchanged}

They contain Eigen, which is under the Mozilla Public License 2.0. Its source code:
https://github.com/eigen-mirror/eigen/tree/1d8b82b0740839c0de7f1242a3585e3390ff5f33`,
      parts: [
        { name: 'ONNX Runtime', licence: 'MIT', source: 'https://github.com/microsoft/onnxruntime/tree/8d85527a010e294a26b274749f74294b2a32cec5', files: ['onnxruntime-LICENSE.txt'] },
        { name: 'Eigen', licence: 'MPL-2.0', source: 'https://github.com/eigen-mirror/eigen/tree/1d8b82b0740839c0de7f1242a3585e3390ff5f33', files: ['mpl-2.0.txt'] },
        { name: 'Third-party notices of ONNX Runtime', licence: 'see each entry', note: 'The complete list of the project. It also names parts that are not in the web build.', files: ['onnxruntime-ThirdPartyNotices.txt'] },
      ],
    },
    {
      out: [`ocr/${v('tesseract.js')}/NOTICE.txt`],
      title: 'Text recognition (OCR) engine files served from this folder',
      intro: `worker.min.js is from the npm package tesseract.js ${v('tesseract.js')}, the tesseract-core-*.wasm.js
files are from tesseract.js-core ${v('tesseract.js-core')}. They contain the libraries listed below.

This software is based in part on the work of the Independent JPEG Group.

${unchanged}`,
      parts: [
        { name: 'tesseract.js', licence: 'Apache-2.0', source: 'https://github.com/naptha/tesseract.js', files: ['node_modules/tesseract.js/LICENSE.md'] },
        { name: 'Code bundled in worker.min.js', licence: 'MIT, BSD-3-Clause', source: 'https://github.com/naptha/tesseract.js', files: ['node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt', ...['regenerator-runtime', 'bmp-js', 'idb-keyval', 'is-url', 'wasm-feature-detect', 'zlibjs'].map((p) => `package:${p}`)] },
        { name: 'tesseract.js-core', licence: 'Apache-2.0', source: 'https://github.com/naptha/tesseract.js-core/tree/v7.0.0', note: 'The same licence text as tesseract.js above.' },
        { name: 'Tesseract', licence: 'Apache-2.0', source: 'https://github.com/Balearica/tesseract/tree/2a9c1c49c360462733c386d2a44fcd22c4e21411', files: ['tesseract-LICENSE.txt'] },
        { name: 'Leptonica', licence: 'BSD-2-Clause', source: 'https://github.com/DanBloomberg/leptonica/tree/4af068b56a9674da915debea4ed7e1b9885b17e8', files: ['leptonica-license.txt'] },
        { name: 'libjpeg', licence: 'IJG', source: 'https://github.com/LuaDist/libjpeg/tree/6c0fcb8ddee365e7abc4d332662b06900612e923', files: ['libjpeg-README.txt'] },
        { name: 'giflib', licence: 'MIT', source: 'https://github.com/mirrorer/giflib/tree/fa37672085ce4b3d62c51627ab3c8cf2dda8009a', files: ['giflib-COPYING.txt'] },
        { name: 'libpng', licence: 'libpng', source: 'https://github.com/glennrp/libpng/tree/a37d4836519517bdce6cb9d956092321eca3e73b', files: ['libpng-LICENSE.txt'] },
        { name: 'libtiff', licence: 'libtiff', source: 'https://gitlab.com/libtiff/libtiff/-/tree/b51bb157123264e26d34c09cc673d213aea61fc7', files: ['libtiff-COPYRIGHT.txt'] },
        { name: 'libwebp', licence: 'BSD-3-Clause', source: 'https://github.com/webmproject/libwebp/tree/20ef03ee351d4ff03fc5ff3ec4804a879d1b9d5c', files: ['libwebp-ocr-COPYING.txt', 'libwebp-ocr-PATENTS.txt'] },
        { name: 'openlibm', licence: 'MIT, ISC, BSD-2-Clause', source: 'https://github.com/JuliaMath/openlibm/tree/ae2d91698508701c83cab83714d42a1146dccf85', files: ['openlibm-LICENSE.md'] },
        { name: 'zlib', licence: 'Zlib', source: 'https://github.com/madler/zlib/tree/21767c654d31d2dccdde4330529775c6c5fd5389', files: ['zlib-ocr-README.txt'] },
        ...runtime,
      ],
    },
    {
      out: [`jq/${v('jq-wasm')}/NOTICE.txt`],
      title: 'JSON query engine served from this folder',
      intro: `jq.wasm is from the npm package jq-wasm ${v('jq-wasm')} (https://www.npmjs.com/package/jq-wasm).

${unchanged}`,
      parts: [
        { name: 'jq-wasm', licence: 'MIT', source: `https://github.com/owenthereal/jq-wasm/tree/v${v('jq-wasm')}`, files: ['node_modules/jq-wasm/LICENSE'] },
        { name: 'jq 1.8.2', licence: 'MIT, with parts under other permissive licences', source: 'https://github.com/jqlang/jq/tree/jq-1.8.2', files: ['jq-COPYING.txt'] },
        { name: 'Oniguruma', licence: 'BSD-2-Clause', source: 'https://github.com/kkos/oniguruma/tree/4ef89209a239c1aea328cf13c05a2807e5c146d1', files: ['oniguruma-COPYING.txt'] },
        ...runtime,
      ],
    },
    {
      out: [`sqlite/${v('@sqlite.org/sqlite-wasm')}/NOTICE.txt`],
      title: 'Database engine served from this folder',
      intro: `sqlite3.wasm is from the npm package @sqlite.org/sqlite-wasm ${v('@sqlite.org/sqlite-wasm')}
(https://www.npmjs.com/package/@sqlite.org/sqlite-wasm).

${unchanged}`,
      parts: [{ name: 'sqlite-wasm and SQLite', licence: 'Apache-2.0 (package), public domain (SQLite)', source: 'https://github.com/sqlite/sqlite-wasm', files: ['node_modules/@sqlite.org/sqlite-wasm/LICENSE.md'] }, ...runtime],
    },
    {
      out: [`pdf-fonts/${v('pdfjs-dist')}-${v('liberation')}/NOTICE.txt`],
      title: 'Fonts for PDFs that do not embed the standard fonts, served from this folder',
      intro: `Foxit*.pfb are from the npm package pdfjs-dist ${v('pdfjs-dist')}. LiberationSans-*.ttf are from the
official release liberation-fonts-ttf-2.1.5.tar.gz.

${unchanged}`,
      parts: [
        { name: 'Foxit fonts (Foxit*.pfb)', licence: 'BSD-3-Clause', source: 'https://github.com/mozilla/pdf.js', files: ['node_modules/pdfjs-dist/standard_fonts/LICENSE_FOXIT'] },
        { name: 'Liberation Sans 2.1.5 (LiberationSans-*.ttf)', licence: 'OFL-1.1', source: 'https://github.com/liberationfonts/liberation-fonts', files: [`public/fonts/${v('liberation')}/LICENSE.txt`] },
      ],
    },
    {
      out: ['licences/whisper.txt', 'repo:deploy/notices/whisper-tiny-5332fcc.txt', 'repo:deploy/notices/whisper-base-64da572.txt'],
      title: 'Speech models: Whisper tiny and Whisper base',
      intro: `The weights are by OpenAI. The files are the ONNX conversions, reduced to 8 bits, that
Xenova published on Hugging Face. Their model cards say Apache-2.0. Morph did not change them.

  https://huggingface.co/Xenova/whisper-tiny/tree/5332fcc35e32a33b86612b9a57a89be7906102b1
  https://huggingface.co/Xenova/whisper-base/tree/64da57285918e20ea79ea5c88eed7197933abaa8`,
      parts: [
        { name: 'Whisper', licence: 'MIT', source: 'https://github.com/openai/whisper', files: ['whisper-LICENSE.txt'] },
        { name: 'ONNX conversions by Xenova', licence: 'Apache-2.0', source: 'https://huggingface.co/Xenova', note: 'The conversions have no licence file of their own. This is the Apache-2.0 text from the transformers.js package of the same author.', files: ['node_modules/@huggingface/transformers/LICENSE'] },
      ],
    },
    {
      out: ['licences/u2netp.txt', 'repo:deploy/notices/u2netp-7112208.txt'],
      title: 'Background removal model: U-2-Net small (u2netp)',
      intro: `The file is the ONNX conversion by BritishWerewolf on Hugging Face. Its model card says
Apache-2.0, like the original. Morph did not change it.

  https://huggingface.co/BritishWerewolf/U-2-Netp/tree/7112208dbac3a3642496c8d54e2f0f9bb3dc1dc8`,
      parts: [{ name: 'U-2-Net', licence: 'Apache-2.0', source: 'https://github.com/xuebinqin/U-2-Net', files: ['u2net-LICENSE.txt'] }],
    },
    {
      out: ['licences/swiftf0.txt', 'repo:deploy/notices/swiftf0-9495fd3.txt'],
      title: 'Model that finds notes: SwiftF0',
      intro: `The file is model.onnx of swift-f0 0.3.0 by Lars Nieradzik. Morph did not change it.

  https://github.com/lars76/swift-f0/tree/9495fd31a532c28aa799fb24b93df77dd8bd7d31

Morph's own scripts contain a port of the parts of the same project that run the model and
turn its result into notes (core.py and music.py), under the same licence.`,
      parts: [{ name: 'SwiftF0', licence: 'MIT', source: 'https://github.com/lars76/swift-f0', files: ['swift-f0-LICENSE.txt'] }],
    },
    {
      out: ['licences/piano.txt', 'repo:deploy/notices/piano-models-1.txt'],
      title: 'Models for piano recordings: Transkun and Beat This!',
      intro: `The Morph project converted the authors' published weights to ONNX (Transkun is split into
two networks, and the tables of the sound analysis are files of their own). The weights were not
trained again. Transkun was trained on the MAESTRO dataset (CC BY-NC-SA 4.0).

  transkun.onnx, transkun-heads.onnx, transkun-mel.f32, transkun-windows.f32
      Transkun V2, from version 2.0.1 of the Python package
  beats-small0.onnx, beats-mel.f32
      Beat This!, the "small0" model (the table was computed with torchaudio)

Morph's own scripts contain a port of the parts of both projects that prepare the sound and
turn the results into notes and beats, under the same licences.`,
      parts: [
        { name: 'Transkun', licence: 'MIT', source: 'https://github.com/Yujia-Yan/Transkun', files: ['transkun-LICENSE.txt'] },
        { name: 'Beat This!', licence: 'MIT', source: 'https://github.com/CPJKU/beat_this', files: ['beat-this-LICENSE.txt'] },
      ],
    },
    {
      out: ['licences/piano-sound.txt', 'repo:deploy/notices/piano-samples-1.txt'],
      title: 'Piano sound: Salamander Grand Piano V3',
      intro: `The piano that plays the notes in the Audio tool is the Salamander Grand Piano V3, a Yamaha C5
recorded by Alexander Holm, under the Creative Commons Attribution 3.0 Unported licence
(https://creativecommons.org/licenses/by/3.0/). The recordings were taken from the FLAC
edition by kinwie; its first home is https://archive.org/details/SalamanderGrandPianoV3.

The Morph project changed it:

  - 4 of the 16 loudness layers are used, and no noises of keys, pedals or strings;
  - every recording starts just before its attack and is cut after 2 to 10 seconds, with a fade;
  - the recordings are MP3 files at 32 kHz instead of FLAC at 48 kHz, in one file (piano.bin);
  - while it plays, Morph changes the pitch by up to a semitone, and the loudness.

Alexander Holm does not endorse Morph or these changes.`,
      parts: [{ name: 'Salamander Grand Piano V3, by Alexander Holm', licence: 'CC BY 3.0', source: 'https://github.com/sfzinstruments/SalamanderGrandPiano/tree/3382bf9496bba2486f5ab0de55a264d1dfc38404', files: ['salamander-LICENSE.txt'] }],
    },
    {
      out: ['licences/tessdata.txt', 'repo:deploy/notices/tessdata-fast-8741641.txt'],
      title: 'Language data for text recognition (OCR)',
      intro: `The files are from tessdata_fast of the Tesseract project. They were compressed with gzip and
are otherwise unchanged.`,
      parts: [{ name: 'tessdata_fast', licence: 'Apache-2.0', source: 'https://github.com/tesseract-ocr/tessdata_fast/tree/87416418657359cb625c412a48b6e1d6d41c29bd', files: ['tessdata_fast-LICENSE.txt'] }],
    },
  ];
}
