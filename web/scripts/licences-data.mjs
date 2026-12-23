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
  'qrcode-generator-LICENSE.txt': `${GH}/kazuhikoarase/qrcode-generator/js2.0.4/LICENSE`,
  'nodable-LICENSE.txt': `${GH}/nodable/val-parsers/4fe544c219e52cb6e302c43a88824a8333babe3e/LICENSE`,
  'fontkit-LICENSE.txt': `${GH}/foliojs/fontkit/d65a577ea30bfce9ce84dc8045860b2abbc1968b/LICENSE`,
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
later version. It is distributed WITHOUT ANY WARRANTY; without even the implied
warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the licence
text below for details. The terms of the Morph web app do not restrict what this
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
        { ...part('ffmpeg'), files: ['ffmpeg-LICENSE.md', 'ffmpeg-COPYING.GPLv2.txt'] },
        { ...part('x264'), note: 'Copyright (C) 2003-2022 x264 project. The GNU GPL version 2 text above applies.' },
        { ...part('x265'), note: 'Copyright 2013-2018 (c) Multicoreware, Inc. The GNU GPL version 2 text above applies.' },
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
      out: ['licences/tessdata.txt', 'repo:deploy/notices/tessdata-fast-8741641.txt'],
      title: 'Language data for text recognition (OCR)',
      intro: `The files are from tessdata_fast of the Tesseract project. They were compressed with gzip and
are otherwise unchanged.`,
      parts: [{ name: 'tessdata_fast', licence: 'Apache-2.0', source: 'https://github.com/tesseract-ocr/tessdata_fast/tree/87416418657359cb625c412a48b6e1d6d41c29bd', files: ['tessdata_fast-LICENSE.txt'] }],
    },
  ];
}
