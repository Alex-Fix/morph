// Fails when the versioned ffmpeg folder name drifts from the installed packages.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';

const version = (pkg) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, 'utf8')).version;
const expected = `${version('@ffmpeg/core')}-${version('@ffmpeg/ffmpeg')}`;
const source = readFileSync('src/app/shared/ffmpeg/ffmpeg-assets.ts', 'utf8');
const angularJson = readFileSync('angular.json', 'utf8');

const errors = [];
if (!source.includes(`FFMPEG_CORE_VERSION = '${expected}'`)) errors.push(`ffmpeg-assets.ts: FFMPEG_CORE_VERSION must be '${expected}'`);
for (const out of [`"output": "ffmpeg/${expected}"`, `"output": "ffmpeg/${expected}/worker-2"`])
  if (!angularJson.includes(out)) errors.push(`angular.json: missing ${out}`);

if (!source.includes("FFMPEG_WORKER_FOLDER = 'worker-2'")) errors.push("ffmpeg-assets.ts: FFMPEG_WORKER_FOLDER must be 'worker-2', the folder in angular.json");

const jqVersion = version('jq-wasm');
if (!angularJson.includes(`"output": "jq/${jqVersion}"`)) errors.push(`angular.json: missing "output": "jq/${jqVersion}"`);
if (!readFileSync('src/app/tools/query/jq-assets.ts', 'utf8').includes(`JQ_VERSION = '${jqVersion}'`)) errors.push(`jq-assets.ts: JQ_VERSION must be '${jqVersion}'`);

const sqliteVersion = version('@sqlite.org/sqlite-wasm');
if (!angularJson.includes(`"output": "sqlite/${sqliteVersion}"`)) errors.push(`angular.json: missing "output": "sqlite/${sqliteVersion}"`);
if (!readFileSync('src/app/tools/sqlite/sqlite-assets.ts', 'utf8').includes(`SQLITE_VERSION = '${sqliteVersion}'`)) errors.push(`sqlite-assets.ts: SQLITE_VERSION must be '${sqliteVersion}'`);

const pyodideVersion = version('pyodide');
if (!angularJson.includes(`"output": "pyodide/${pyodideVersion}"`)) errors.push(`angular.json: missing "output": "pyodide/${pyodideVersion}"`);
if (!readFileSync('src/app/tools/python/python-assets.ts', 'utf8').includes(`PYODIDE_VERSION = '${pyodideVersion}'`)) errors.push(`python-assets.ts: PYODIDE_VERSION must be '${pyodideVersion}'`);
if (!readFileSync('src/pyodide/NOTICE.txt', 'utf8').includes(`Pyodide ${pyodideVersion}`)) errors.push(`src/pyodide/NOTICE.txt: must name Pyodide ${pyodideVersion}`);
if (JSON.parse(readFileSync('package.json', 'utf8')).dependencies.pyodide !== pyodideVersion) errors.push('package.json: pyodide must be pinned to an exact version');

// The JavaScript sandbox: the quickjs-wasi package holds the engine and its loader, pinned exactly.
const quickjsVersion = version('quickjs-wasi');
if (JSON.parse(readFileSync('package.json', 'utf8')).dependencies['quickjs-wasi'] !== quickjsVersion) errors.push(`package.json: quickjs-wasi must be pinned exactly to ${quickjsVersion}`);
if (!angularJson.includes(`"output": "quickjs/quickjs-wasi-${quickjsVersion}"`)) errors.push(`angular.json: missing "output": "quickjs/quickjs-wasi-${quickjsVersion}"`);
if (!readFileSync('src/app/tools/javascript/js-assets.ts', 'utf8').includes(`QUICKJS_VERSION = '${quickjsVersion}'`)) errors.push(`js-assets.ts: QUICKJS_VERSION must be '${quickjsVersion}'`);
if (!readFileSync('src/quickjs/NOTICE.txt', 'utf8').includes(`quickjs-wasi ${quickjsVersion}`)) errors.push(`src/quickjs/NOTICE.txt: must name quickjs-wasi ${quickjsVersion}`);

const pdfjsVersion = version('pdfjs-dist');
if (!readFileSync('src/app/tools/pdf/pdf-assets.ts', 'utf8').includes(`PDFJS_VERSION = '${pdfjsVersion}'`)) errors.push(`pdf-assets.ts: PDFJS_VERSION must be '${pdfjsVersion}'`);

const ortVersion = version('onnxruntime-web');
if (!angularJson.includes(`"output": "ort/${ortVersion}"`)) errors.push(`angular.json: missing "output": "ort/${ortVersion}"`);
if (!readFileSync('src/app/tools/audio/stt-assets.ts', 'utf8').includes(`ORT_VERSION = '${ortVersion}'`)) errors.push(`stt-assets.ts: ORT_VERSION must be '${ortVersion}'`);
if (!angularJson.includes(`"output": "ort/${ortVersion}/threads"`)) errors.push(`angular.json: missing "output": "ort/${ortVersion}/threads"`);
const ortBytes = statSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm').size;
if (!readFileSync('src/app/tools/audio/stt-assets.ts', 'utf8').includes(`ORT_WASM_BYTES = ${ortBytes};`)) errors.push(`stt-assets.ts: ORT_WASM_BYTES must be ${ortBytes}`);
if (!readFileSync('src/app/tools/bgremove/bg-assets.ts', 'utf8').includes(`ORT_VERSION = '${ortVersion}'`)) errors.push(`bg-assets.ts: ORT_VERSION must be '${ortVersion}'`);
if (!angularJson.includes('"models/**"')) errors.push('angular.json: the public assets must ignore models/** (the speech models are served by nginx, not built into the app)');

const ocrVersion = version('tesseract.js');
if (version('tesseract.js-core') !== ocrVersion) errors.push(`tesseract.js-core must have the same version as tesseract.js (${ocrVersion}); the OCR folder is versioned by it`);
if (!angularJson.includes(`"output": "ocr/${ocrVersion}"`)) errors.push(`angular.json: missing "output": "ocr/${ocrVersion}"`);
if (!angularJson.includes(`"output": "ocr/${ocrVersion}/worker-2"`)) errors.push(`angular.json: missing "output": "ocr/${ocrVersion}/worker-2"`);
if (!readFileSync('src/app/core/ocr/ocr-assets.ts', 'utf8').includes(`OCR_VERSION = '${ocrVersion}'`)) errors.push(`ocr-assets.ts: OCR_VERSION must be '${ocrVersion}'`);
if (!angularJson.includes('"ocr-lang/**"')) errors.push('angular.json: the public assets must ignore ocr-lang/** (the OCR language data is served by the host, not built into the app)');

// The fonts of Word to PDF, Text to PDF and PDF forms: the unchanged files of the official release (liberation-fonts-ttf-2.1.5.tar.gz, SIL Open Font License 1.1).
const FONT_SUMS = {
  'LICENSE.txt': '93fed46019c38bbe566b479d22148e2e8a1e85ada614accb0211c37b2c61c19b',
  'LiberationMono-Bold.ttf': 'bd62a0672d0b9b6710b01df434c80ad54fa5f0835207eb7b17b7a761463067bb',
  'LiberationMono-BoldItalic.ttf': '79451f3c09fe25116098853b7a2ca6e2436220ccc11af022979adbcf195be130',
  'LiberationMono-Italic.ttf': '605c01c711b44480a7508d349dfbf3264e81fa43d69e61cfa7d10b86e764c4d1',
  'LiberationMono-Regular.ttf': 'f2b83c763e8afd21709333370bed4774337fae82267937e2b5aea7e2fbd922c1',
  'LiberationSans-Bold.ttf': '788abee4c806d660e8aee46689dd8540cd4bb98da03dcc9d171ce3efd99a9173',
  'LiberationSans-BoldItalic.ttf': '698da70fc191cc5f33ad4d6d3fe830fe4624b898ea2e3169955928b7c491f1ee',
  'LiberationSans-Italic.ttf': 'e5bae5c4cde31f22142753855f4f8fb86da6ff39955ed3c0a11248b0d16948b0',
  'LiberationSans-Regular.ttf': '76d04c18ea243f426b7de1f3ad208e927008f961dc5945e5aad352d0dfde8ee8',
  'LiberationSerif-Bold.ttf': 'd754ba427cfe0bca54ae052384baa8f842da5bd6550ad4da024ac441e7a7d5ce',
  'LiberationSerif-BoldItalic.ttf': 'f17db8af71e24d2066b587546021d4f0b296be389512b658dec3c09affeb11a7',
  'LiberationSerif-Italic.ttf': '0e3dea9f8d613e006ccfa62201f33e265d19167bd0907725c3e145368b04fc2e',
  'LiberationSerif-Regular.ttf': '058ea80864aef09a23f45cbec2bb5400bc3dfbdea01c3f10538a21fcb497fb74',
};
const fontsVersion = /FONTS_VERSION = '([^']+)'/.exec(readFileSync('src/app/shared/pdf/pdf-fonts.ts', 'utf8'))?.[1];
const fontDir = `public/fonts/${fontsVersion}`;
// The PDF tools use the same Liberation Sans in place of the older one (GPL) that pdfjs-dist brings.
const pdfFonts = `pdf-fonts/${pdfjsVersion}-${fontsVersion}`;
if (!angularJson.includes(`"output": "${pdfFonts}"`)) errors.push(`angular.json: missing "output": "${pdfFonts}"`);
if (!angularJson.includes(`"input": "${fontDir}"`)) errors.push(`angular.json: ${pdfFonts} must take LiberationSans-*.ttf from ${fontDir}`);
if (/"glob": "[^"]*ttf[^"]*",\s*"input": "node_modules\/pdfjs-dist/.test(angularJson)) errors.push('angular.json: do not copy the .ttf files of pdfjs-dist, they are Liberation 1.x under the GPL');
if (!readFileSync('src/app/tools/pdf/pdf-assets.ts', 'utf8').includes(`PDF_FONTS_LIBERATION = '${fontsVersion}'`)) errors.push(`pdf-assets.ts: PDF_FONTS_LIBERATION must be '${fontsVersion}'`);
const fontFiles = readdirSync(fontDir).sort();
if (fontFiles.join() !== Object.keys(FONT_SUMS).join()) errors.push(`${fontDir}: must hold exactly ${Object.keys(FONT_SUMS).join(', ')}`);
for (const f of fontFiles) if (createHash('sha256').update(readFileSync(`${fontDir}/${f}`)).digest('hex') !== FONT_SUMS[f]) errors.push(`${fontDir}/${f}: not the file of the official release`);
if (readdirSync('public/fonts').length !== 1) errors.push('public/fonts: must hold one version only');

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`ffmpeg assets versioned as ${expected}`);
