// Headless Chrome under Morph's real Content-Security-Policy: speed in a Web Worker, renderers, bundle sizes.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { buildCsp } from '../../../web/scripts/csp-lib.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
mkdirSync(root + 'out', { recursive: true });
mkdirSync(root + 'ort', { recursive: true });
for (const f of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) copyFileSync(`${root}node_modules/onnxruntime-web/dist/${f}`, `${root}ort/${f}`);
// VexFlow ships its fonts as data: URLs, which font-src 'self' blocks; write them out as files for the core build.
for (const f of ['bravura', 'academico']) writeFileSync(`${root}out/${f}.woff2`, Buffer.from(readFileSync(`${root}node_modules/vexflow/build/esm/src/fonts/${f}.js`, 'utf8').match(/base64,([A-Za-z0-9+/=]+)/)[1], 'base64'));
const size = (b) => ({ raw: b.length, gzip: gzipSync(b).length, br: brotliCompressSync(b).length });
const sizes = {};
for (const name of ['worker', 'page', 'r-vexflow', 'r-vexcore', 'r-osmd', 'r-abcjs', 'r-verovio']) {
  await build({ entryPoints: [`${root}src/${name}.js`], outfile: `${root}out/${name}.js`, bundle: true, minify: true, format: 'esm', platform: 'browser', external: ['module', 'fs', 'path', 'url', 'node:*'], logLevel: 'error' });
  if (name.startsWith('r-')) sizes[name.slice(2)] = size(readFileSync(`${root}out/${name}.js`));
}
for (const [k, f] of [['bp model', 'vendor/bp/nmp.onnx'], ['swiftf0 model', 'vendor/swift/model.onnx'], ['ort wasm (already shipped)', 'ort/ort-wasm-simd-threaded.wasm']]) sizes[k] = size(readFileSync(root + f));
for (const f of ['bravura', 'academico']) sizes[f + ' woff2'] = size(readFileSync(`${root}out/${f}.woff2`));
console.log(JSON.stringify(sizes, null, 1));

const csp = buildCsp([]);
const server = createServer((req, res) => {
  const p = req.url.split('?')[0];
  if (p.startsWith('/p/')) { res.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': csp }); res.end(`<!doctype html><meta charset=utf-8><body style="background:#fff;margin:0"><div id="s" style="width:360px"></div><script type="module" src="/out/${p.slice(3)}.js"></script>`); return; }
  if (!/^\/(out|ort|vendor)\/[\w./-]+$/.test(p) || p.includes('..')) { res.writeHead(404); res.end(); return; }
  try { const body = readFileSync(root + p.slice(1)); res.writeHead(200, { 'content-type': /\.m?js$/.test(p) ? 'text/javascript' : p.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream', 'content-security-policy': csp }); res.end(body); } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true });
const result = { chrome: browser.version() };
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/p/page`);
  await page.waitForFunction(() => window.run);
  result.speed = await page.evaluate(() => window.run());
  const xml = await page.evaluate(() => window.xml);
  writeFileSync(root + 'out/sample.musicxml', xml);
  result.render = {};
  for (const lib of ['vexflow', 'vexcore', 'osmd', 'abcjs', 'verovio']) {
    const p = await browser.newPage({ viewport: { width: 360, height: 400 } });
    const logs = [], violations = [];
    p.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 160)); });
    p.on('pageerror', (e) => logs.push(e.message.slice(0, 160)));
    await p.addInitScript(() => { window.v = []; document.addEventListener('securitypolicyviolation', (e) => window.v.push(e.violatedDirective + ' ' + String(e.blockedURI).slice(0, 20))); });
    try {
      await p.goto(`${base}/p/r-${lib}`);
      await p.waitForFunction(() => window.render);
      const t = Date.now();
      const r = await p.evaluate((x) => window.render(x), xml);
      violations.push(...(await p.evaluate(() => window.v)));
      result.render[lib] = { r, ms: Date.now() - t, violations: [...new Set(violations)], errors: logs.slice(0, 4) };
      await p.screenshot({ path: `${root}out/${lib}.png` });
    } catch (e) { result.render[lib] = { failed: e.message.slice(0, 200), errors: logs.slice(0, 4) }; }
    await p.close();
  }
  result.pageErrors = errors;
} finally {
  await browser.close();
  server.close();
}
console.log(JSON.stringify(result, null, 1));
writeFileSync(root + 'out/browser.json', JSON.stringify({ sizes, ...result }, null, 1));
