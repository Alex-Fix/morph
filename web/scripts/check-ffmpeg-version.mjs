// Fails when the versioned ffmpeg folder name drifts from the installed packages.
import { readFileSync } from 'node:fs';

const version = (pkg) => JSON.parse(readFileSync(`node_modules/${pkg}/package.json`, 'utf8')).version;
const expected = `${version('@ffmpeg/core')}-${version('@ffmpeg/ffmpeg')}`;
const source = readFileSync('src/app/tools/video/video-format.ts', 'utf8');
const angularJson = readFileSync('angular.json', 'utf8');

const errors = [];
if (!source.includes(`FFMPEG_CORE_VERSION = '${expected}'`)) errors.push(`video-format.ts: FFMPEG_CORE_VERSION must be '${expected}'`);
for (const out of [`"output": "ffmpeg/${expected}"`, `"output": "ffmpeg/${expected}/worker"`])
  if (!angularJson.includes(out)) errors.push(`angular.json: missing ${out}`);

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

// The JavaScript sandbox: quickjs-emscripten-core, its ffi types and the quickjs-ng wasm build move together, pinned exactly.
const quickjsVersion = version('quickjs-emscripten-core');
const deps = JSON.parse(readFileSync('package.json', 'utf8')).dependencies;
for (const pkg of ['quickjs-emscripten-core', '@jitl/quickjs-ffi-types', '@jitl/quickjs-ng-wasmfile-release-sync']) {
  if (deps[pkg] !== quickjsVersion) errors.push(`package.json: ${pkg} must be pinned exactly to ${quickjsVersion} (the same version as quickjs-emscripten-core)`);
  if (version(pkg) !== quickjsVersion) errors.push(`node_modules/${pkg} is ${version(pkg)}, expected ${quickjsVersion}`);
}
if (!angularJson.includes(`"output": "quickjs/ng-${quickjsVersion}"`)) errors.push(`angular.json: missing "output": "quickjs/ng-${quickjsVersion}"`);
if (!readFileSync('src/app/tools/javascript/js-assets.ts', 'utf8').includes(`QUICKJS_VERSION = '${quickjsVersion}'`)) errors.push(`js-assets.ts: QUICKJS_VERSION must be '${quickjsVersion}'`);
if (!readFileSync('src/quickjs/NOTICE.txt', 'utf8').includes(`quickjs-emscripten ${quickjsVersion}`)) errors.push(`src/quickjs/NOTICE.txt: must name quickjs-emscripten ${quickjsVersion}`);

const pdfjsVersion = version('pdfjs-dist');
if (!angularJson.includes(`"output": "pdf-fonts/${pdfjsVersion}"`)) errors.push(`angular.json: missing "output": "pdf-fonts/${pdfjsVersion}"`);
if (!readFileSync('src/app/tools/pdf/pdf-assets.ts', 'utf8').includes(`PDFJS_VERSION = '${pdfjsVersion}'`)) errors.push(`pdf-assets.ts: PDFJS_VERSION must be '${pdfjsVersion}'`);

const ortVersion = version('onnxruntime-web');
if (!angularJson.includes(`"output": "ort/${ortVersion}"`)) errors.push(`angular.json: missing "output": "ort/${ortVersion}"`);
if (!readFileSync('src/app/tools/audio/stt-assets.ts', 'utf8').includes(`ORT_VERSION = '${ortVersion}'`)) errors.push(`stt-assets.ts: ORT_VERSION must be '${ortVersion}'`);
if (!readFileSync('src/app/tools/bgremove/bg-assets.ts', 'utf8').includes(`ORT_VERSION = '${ortVersion}'`)) errors.push(`bg-assets.ts: ORT_VERSION must be '${ortVersion}'`);
if (!angularJson.includes('"models/**"')) errors.push('angular.json: the public assets must ignore models/** (the speech models are served by nginx, not built into the app)');

const ocrVersion = version('tesseract.js');
if (version('tesseract.js-core') !== ocrVersion) errors.push(`tesseract.js-core must have the same version as tesseract.js (${ocrVersion}); the OCR folder is versioned by it`);
if (!angularJson.includes(`"output": "ocr/${ocrVersion}"`)) errors.push(`angular.json: missing "output": "ocr/${ocrVersion}"`);
if (!readFileSync('src/app/core/ocr/ocr-assets.ts', 'utf8').includes(`OCR_VERSION = '${ocrVersion}'`)) errors.push(`ocr-assets.ts: OCR_VERSION must be '${ocrVersion}'`);
if (!angularJson.includes('"ocr-lang/**"')) errors.push('angular.json: the public assets must ignore ocr-lang/** (the OCR language data is served by the host, not built into the app)');

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`ffmpeg assets versioned as ${expected}`);
