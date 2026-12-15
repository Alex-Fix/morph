// Proves that Word (.docx) preview works in the production build, in a real browser.
// Every .docx once failed in the built app while the unit tests (Node) passed, because the bundler puts the
// CommonJS library's API on `default`. This opens the built /docs page, chooses a generated .docx and
// checks that the preview shows its text.
//
//   npm run build && npm run check:docx        (needs Chrome: CHROME=/usr/bin/google-chrome by default)
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'web', 'browser');
const require = createRequire(join(root, 'package.json'));
const { chromium } = require('playwright-core');
const JSZip = require('jszip');
if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/web/browser is missing: run `npm run build` first.');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(dist, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) file = join(dist, 'index.html');
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;

const zip = new JSZip();
zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello docx preview</w:t></w:r></w:p></w:body></w:document>');
const buffer = Buffer.from(await zip.generateAsync({ type: 'uint8array' }));

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
let failure = null;
try {
  const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { localStorage.setItem('morph.tour-banner', 'dismissed'); localStorage.setItem('morph.tour', 'done'); });
  await page.goto(`${base}/docs`);
  await page.setInputFiles('input[type=file][accept*=docx]', { name: 'test.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer });
  try {
    await page.locator('.preview', { hasText: 'Hello docx preview' }).waitFor({ timeout: 15000 });
  } catch {
    const alert = await page.locator('[role=alert]').allTextContents();
    failure = `The built app did not show the .docx preview. Alerts: ${JSON.stringify(alert)} Page errors: ${JSON.stringify(errors)}`;
  }
} finally {
  await browser.close();
  server.close();
}
if (failure) throw new Error(failure);
console.log('Docx check passed: the built app previews a .docx.');
