// Offline support checks.
//   node scripts/offline.mjs           writes dist/offline.json: the heavy files that are not cached on first load, with sizes
//   node scripts/offline.mjs --verify  reads dist/ngsw.json and fails when a page could not open offline
// The heavy files are everything the service worker caches lazily: the ffmpeg core, the speech engine's WebAssembly runtime (ort) and the PDF font files the OCR engine (worker and WebAssembly, /ocr/) the SQLite engine (WebAssembly, /sqlite/) the Python runtime (Pyodide, /pyodide/) the JavaScript engine (QuickJS-ng, /quickjs/) the C# engine (.NET and Roslyn, /csharp/) and the fonts Word to PDF, Text to PDF and PDF forms put into a PDF (Liberation, /fonts/). The OCR language data is not part of the build (the host serves /ocr-lang/) and the engine keeps each language in the browser after its first use.
// The speech, background and notes models themselves are not part of the build (nginx serves /models/) and are saved by the page when the visitor asks.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'web', 'browser');
const verify = process.argv.includes('--verify');

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}
const url = (file) => '/' + relative(dist, file).split('\\').join('/');

if (!verify) {
  const list = (name) => (existsSync(join(dist, name)) ? [...walk(join(dist, name))].map((f) => ({ url: url(f), size: statSync(f).size })).sort((a, b) => a.url.localeCompare(b.url)) : []);
  const ffmpeg = list('ffmpeg');
  const ort = list('ort');
  if (ffmpeg.length === 0) throw new Error('No files under dist/ffmpeg: the video and audio tools would not work offline.');
  if (!ort.some((f) => f.url.endsWith('.wasm')) || !ort.some((f) => f.url.endsWith('.mjs'))) throw new Error('No runtime files under dist/ort: speech to text would not work offline.');
  if (existsSync(join(dist, 'models'))) throw new Error('dist/models exists: the speech models must be served by nginx from /models/, not built into the app.');
  const fonts = list('pdf-fonts');
  if (fonts.length === 0) throw new Error('No files under dist/pdf-fonts: PDFs without embedded fonts would not render offline.');
  for (const need of ['FoxitSerif.pfb', 'FoxitFixed.pfb', 'FoxitSymbol.pfb', 'FoxitDingbats.pfb', ...['Regular', 'Bold', 'Italic', 'BoldItalic'].map((s) => `LiberationSans-${s}.ttf`)])
    if (!fonts.some((f) => f.url.endsWith('/' + need))) throw new Error(`No ${need} under dist/pdf-fonts: PDFs without embedded fonts would not render.`);
  const wordFonts = list('fonts');
  for (const family of ['Sans', 'Serif', 'Mono']) for (const style of ['Regular', 'Bold', 'Italic', 'BoldItalic'])
    if (!wordFonts.some((f) => f.url.endsWith(`/Liberation${family}-${style}.ttf`))) throw new Error(`No Liberation${family}-${style}.ttf under dist/fonts: Word to PDF, Text to PDF and PDF forms would not work offline.`);
  if (!wordFonts.some((f) => f.url.endsWith('/LICENSE.txt'))) throw new Error('No LICENSE.txt under dist/fonts: the font licence must be served with the fonts.');
  const ocr = list('ocr');
  if (!ocr.some((f) => f.url.endsWith('worker.min.js')) || !ocr.some((f) => f.url.endsWith('.wasm.js'))) throw new Error('No engine files under dist/ocr: scanned PDFs could not be read offline.');
  if (existsSync(join(dist, 'ocr-lang'))) throw new Error('dist/ocr-lang exists: the language data must be served by the host from /ocr-lang/, not built into the app.');
  const sqlite = list('sqlite');
  if (!sqlite.some((f) => f.url.endsWith('sqlite3.wasm'))) throw new Error('No engine under dist/sqlite: the SQLite tool would not work offline.');
  const pyodide = list('pyodide');
  for (const need of ['pyodide.asm.wasm', 'pyodide.asm.mjs', 'pyodide.mjs', 'python_stdlib.zip', 'pyodide-lock.json', 'NOTICE.txt'])
    if (!pyodide.some((f) => f.url.endsWith('/' + need))) throw new Error(`No ${need} under dist/pyodide: the Python tool would not work offline.`);
  if (pyodide.some((f) => /\.(whl|so)$|\/packages\//.test(f.url))) throw new Error('dist/pyodide holds package files: only the Python core is served.');
  const quickjs = list('quickjs');
  for (const need of ['quickjs.wasm', 'encoding.so', 'structured-clone.so', 'NOTICE.txt'])
    if (!quickjs.some((f) => f.url.endsWith('/' + need))) throw new Error(`No ${need} under dist/quickjs: the JavaScript tool would not work offline.`);
  // The JavaScript engine is loaded from /quickjs/ only. A copy at the site root would be prefetched by every visitor (the app group takes /*.wasm).
  for (const name of readdirSync(dist)) if (/^quickjs.*\.wasm$/.test(name)) throw new Error(`dist/${name}: the JavaScript engine must only be served from /quickjs/, not from the site root.`);
  const csharp = list('csharp').filter((f) => f.url !== '/csharp/index.html'); // the page /csharp lands in the same folder
  const engineFile = join(dist, 'csharp', 'engine.json');
  if (!existsSync(engineFile)) throw new Error('No engine under dist/csharp: run npm run build:csharp before ng build.');
  const engine = JSON.parse(readFileSync(engineFile, 'utf8'));
  for (const need of ['run.worker.js', 'compile.worker.js', 'NOTICE.txt', ...engine.files.map((f) => `files/${f.name}`)])
    if (!csharp.some((f) => f.url === `/csharp/${engine.version}/${need}`)) throw new Error(`No ${need} under dist/csharp/${engine.version}: the C# tool would not work offline.`);
  const files = [...ffmpeg, ...ort, ...fonts, ...wordFonts, ...ocr, ...sqlite, ...pyodide, ...quickjs, ...csharp];
  const bytes = files.reduce((n, f) => n + f.size, 0);
  writeFileSync(join(dist, 'offline.json'), JSON.stringify({ files, bytes }));
  console.log(`Offline: ${files.length} heavy files, ${(bytes / 1048576).toFixed(1)} MB listed in offline.json`);
} else {
  const ngsw = JSON.parse(readFileSync(join(dist, 'ngsw.json'), 'utf8'));
  const group = (name) => ngsw.assetGroups.find((g) => g.name === name);
  const app = group('app');
  const lazy = group('ffmpeg-core');
  const jq = group('jq-wasm');
  const ortGroup = group('ort-wasm');
  const fontsGroup = group('pdf-fonts');
  const wordFontsGroup = group('fonts');
  const ocrGroup = group('ocr');
  const sqliteGroup = group('sqlite-wasm');
  const pyodideGroup = group('pyodide');
  const quickjsGroup = group('quickjs');
  const csharpGroup = group('csharp');
  const problems = [];
  if (!app || app.installMode !== 'prefetch') problems.push('the "app" asset group must prefetch');
  if (!lazy || lazy.installMode !== 'lazy') problems.push('the "ffmpeg-core" asset group must exist and be lazy');
  const prefetched = new Set(app?.urls ?? []);
  if (!jq || jq.installMode !== 'lazy') problems.push('the "jq-wasm" asset group must exist and be lazy');
  if (!ortGroup || ortGroup.installMode !== 'lazy') problems.push('the "ort-wasm" asset group must exist and be lazy');
  if (!fontsGroup || fontsGroup.installMode !== 'lazy') problems.push('the "pdf-fonts" asset group must exist and be lazy');
  if (!wordFontsGroup || wordFontsGroup.installMode !== 'lazy' || wordFontsGroup.updateMode !== 'lazy') problems.push('the "fonts" asset group must exist and be lazy');
  if (!ocrGroup || ocrGroup.installMode !== 'lazy') problems.push('the "ocr" asset group must exist and be lazy');
  if (!sqliteGroup || sqliteGroup.installMode !== 'lazy') problems.push('the "sqlite-wasm" asset group must exist and be lazy');
  if (!pyodideGroup || pyodideGroup.installMode !== 'lazy') problems.push('the "pyodide" asset group must exist and be lazy');
  if (!quickjsGroup || quickjsGroup.installMode !== 'lazy' || quickjsGroup.updateMode !== 'lazy') problems.push('the "quickjs" asset group must exist and be lazy');
  if (!csharpGroup || csharpGroup.installMode !== 'lazy' || csharpGroup.updateMode !== 'lazy') problems.push('the "csharp" asset group must exist and be lazy');
  const pyodideUrls = new Set(pyodideGroup?.urls ?? []);
  const quickjsUrls = new Set(quickjsGroup?.urls ?? []);
  const csharpUrls = new Set(csharpGroup?.urls ?? []);
  const sqliteUrls = new Set(sqliteGroup?.urls ?? []);
  const ocrUrls = new Set(ocrGroup?.urls ?? []);
  const fontUrls = new Set(fontsGroup?.urls ?? []);
  const wordFontUrls = new Set(wordFontsGroup?.urls ?? []);
  const ortUrls = new Set(ortGroup?.urls ?? []);
  const lazyUrls = new Set([...(lazy?.urls ?? []), ...ortUrls, ...fontUrls, ...wordFontUrls, ...ocrUrls, ...sqliteUrls, ...pyodideUrls, ...quickjsUrls, ...csharpUrls]);
  const jqUrls = new Set(jq?.urls ?? []);
  // Every script, style, wasm and the page shell must be installed up front, or a tool page would fail offline.
  for (const f of walk(dist)) {
    const u = url(f);
    if (/^\/models\//.test(u)) { problems.push(`${u} must not be in the build output`); continue; }
    if (/^\/ort\//.test(u)) { if (!ortUrls.has(u)) problems.push(`${u} is not in the lazy ort group`); continue; }
    if (/^\/ocr-lang\//.test(u)) { problems.push(`${u} must not be in the build output`); continue; }
    if (/^\/ocr\//.test(u)) { if (!ocrUrls.has(u)) problems.push(`${u} is not in the lazy ocr group`); continue; }
    if (/^\/pdf-fonts\//.test(u)) { if (!fontUrls.has(u)) problems.push(`${u} is not in the lazy pdf-fonts group`); continue; }
    if (/^\/fonts\//.test(u)) { if (!wordFontUrls.has(u)) problems.push(`${u} is not in the lazy fonts group`); continue; }
    if (/^\/jq\//.test(u)) { if (!jqUrls.has(u)) problems.push(`${u} is not in the lazy jq group`); continue; }
    if (/^\/pyodide\//.test(u)) { if (!pyodideUrls.has(u)) problems.push(`${u} is not in the lazy pyodide group`); continue; }
    if (/^\/quickjs\//.test(u)) { if (!quickjsUrls.has(u)) problems.push(`${u} is not in the lazy quickjs group`); continue; }
    if (/^\/csharp\//.test(u) && u !== '/csharp/index.html') { if (!csharpUrls.has(u)) problems.push(`${u} is not in the lazy csharp group`); continue; }
    if (/^\/quickjs[^/]*\.wasm$/.test(u)) { problems.push(`${u}: the JavaScript engine must only be served from /quickjs/`); continue; }
    if (/^\/sqlite\//.test(u)) { if (!sqliteUrls.has(u)) problems.push(`${u} is not in the lazy sqlite group`); continue; }
    if (/^\/ffmpeg\//.test(u)) { if (!lazyUrls.has(u)) problems.push(`${u} is not in the lazy ffmpeg group`); continue; }
    if (/\.(js|css|wasm)$/.test(u) && !prefetched.has(u)) problems.push(`${u} is not prefetched`);
  }
  for (const u of ['/index.html', '/manifest.webmanifest', '/offline.json']) if (!prefetched.has(u)) problems.push(`${u} is not prefetched`);
  if (ngsw.index !== '/index.html') problems.push('the navigation fallback must be /index.html');
  const listed = JSON.parse(readFileSync(join(dist, 'offline.json'), 'utf8')).files.map((f) => f.url);
  for (const u of listed) if (!lazyUrls.has(u)) problems.push(`${u} is listed in offline.json but not cached by the service worker`);
  for (const g of ['ffmpeg-core', 'jq-wasm', 'ort-wasm', 'pdf-fonts', 'fonts', 'ocr', 'sqlite-wasm', 'pyodide', 'quickjs', 'csharp']) for (const u of group(g)?.urls ?? []) if (prefetched.has(u)) problems.push(`${u} is in the lazy group ${g} but also prefetched`);
  if (problems.length) {
    console.error('Offline check failed:\n - ' + problems.join('\n - '));
    process.exit(1);
  }
  console.log(`Offline check passed: ${prefetched.size} files prefetched, ${lazyUrls.size + jqUrls.size} cached on request.`);
}
