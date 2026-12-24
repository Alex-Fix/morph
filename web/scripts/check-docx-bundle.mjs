// Proves that the Word (.docx) tools work in the production build, in a real browser and under the site's own Content-Security-Policy.
// Every .docx once failed in the built app while the unit tests (Node) passed, because the bundler puts the
// CommonJS library's API on `default`. This opens the built /docs page and
//   1. previews a generated .docx,
//   2. turns one into a PDF: letters of all nine languages, list numbers, a table and a cropped picture,
//   3. does that again offline, after the service worker has seen the fonts once.
// PDF forms (/pdf, Fill form) use the same font: one is filled with Cyrillic online, offline after that, and offline before the font was saved.
// Text to PDF uses the same fonts: it is checked online, offline with the saved fonts, offline before they were saved, and offline after one short PDF
// (which must save the other styles and families too).
//
//   npm run build && npm run check:docx        (needs Chrome: CHROME=/usr/bin/google-chrome by default)
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'web', 'browser');
const require = createRequire(join(root, 'package.json'));
const { chromium } = require('playwright-core');
const JSZip = require('jszip');
const sharp = require('sharp');
const { PDFDocument } = require('pdf-lib');
const { getDocument } = await import(require.resolve('pdfjs-dist/legacy/build/pdf.mjs'));
if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/web/browser is missing: run `npm run build` first.');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
const csp = /Content-Security-Policy "([^"]+)"/.exec(readFileSync(join(root, 'dist', 'web', 'security-headers.conf'), 'utf8'))[1];
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(dist, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!existsSync(file)) file = join(dist, 'index.html');
  res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'content-security-policy': csp });
  createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${server.address().port}`;

const zip = new JSZip();
zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello docx preview</w:t></w:r></w:p></w:body></w:document>');
const buffer = Buffer.from(await zip.generateAsync({ type: 'uint8array' }));

const WORDS = {
  en: 'The quick brown fox, office fluff', pl: 'Zażółć gęślą jaźń ŁÓDŹ', uk: 'Щастя єднає їжака ґречно 100 ₴', de: 'Größe Übung Straße', es: 'El pingüino señaló ¿qué?',
  fr: 'Cœur, œuvre, façade, Noël', pt: 'Ação, coração, não', it: 'Perché, città, virtù', tr: 'Yağız şoför İIıi ĞÜŞÇ',
};
/** A document with everything the PDF has to get right. The picture is red with a blue half that Word cuts off. */
async function report() {
  const pic = await sharp({ create: { width: 200, height: 100, channels: 3, background: '#e00000' } }).composite([{ input: await sharp({ create: { width: 100, height: 100, channels: 3, background: '#0000e0' } }).png().toBuffer(), left: 100, top: 0 }]).jpeg().toBuffer();
  const doc = await JSZip.loadAsync(buffer);
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const p = (text, level) => `<w:p><w:pPr>${level === undefined ? '' : `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="1"/></w:numPr>`}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
  const lvl = (i, format, text) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/></w:lvl>`;
  doc.file('word/document.xml', `<?xml version="1.0"?><w:document ${ns}><w:body>${Object.values(WORDS).map((t) => p(t)).join('')}<w:p><w:r><w:rPr><w:vanish></w:vanish></w:rPr><w:t>TOPSECRET</w:t></w:r></w:p>${p('Scope', 0)}${p('first', 1)}${p('second', 1)}${p('Price', 0)}
    <w:tbl><w:tr><w:tc>${p('Cell A')}</w:tc><w:tc>${p('Cell B')}</w:tc></w:tr></w:tbl>
    <w:p><w:r><w:drawing><wp:inline><wp:extent cx="1270000" cy="1270000"/><wp:docPr id="1" name="p"/><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="pic"/><a:srcRect r="50000"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>`);
  doc.file('word/numbering.xml', `<?xml version="1.0"?><w:numbering ${ns}><w:abstractNum w:abstractNumId="0">${lvl(0, 'decimal', '%1.')}${lvl(1, 'lowerLetter', '%2)')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`);
  doc.file('word/media/p.jpg', pic);
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  doc.file('word/_rels/document.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="n" Type="${rel}/numbering" Target="numbering.xml"/><Relationship Id="pic" Type="${rel}/image" Target="media/p.jpg"/></Relationships>`);
  return Buffer.from(await doc.generateAsync({ type: 'uint8array' }));
}

async function pdfText(bytes) {
  const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const pdf = await task.promise;
  let text = '';
  for (let i = 1; i <= pdf.numPages; i++) text += (await (await pdf.getPage(i)).getTextContent()).items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join('') + '\n';
  await task.destroy();
  return text.replace(/[ \t]+/g, ' ');
}

const mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const problems = [];
/** Asks the page until it says yes. `waitForFunction` does not wait for the answer of an async function: its promise already counts as a yes. */
async function until(page, ask, arg) {
  for (const end = Date.now() + 60000; Date.now() < end; await page.waitForTimeout(500)) if (await page.evaluate(ask, arg)) return;
  throw new Error(`Still waiting after a minute for: ${ask}`);
}
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  const outside = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  context.on('request', (r) => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) outside.push(r.url()); });
  await page.addInitScript(() => { localStorage.setItem('morph.tour-banner', 'dismissed'); localStorage.setItem('morph.tour', 'done'); });
  const say = async (what) => problems.push(`${what} Alerts: ${JSON.stringify(await page.locator('[role=alert]').allTextContents())} Page errors: ${JSON.stringify(errors)}`);

  await page.goto(`${base}/docs`);
  await page.setInputFiles('input[type=file][accept*=docx]', { name: 'test.docx', mimeType, buffer });
  await page.locator('.preview', { hasText: 'Hello docx preview' }).waitFor({ timeout: 15000 }).catch(() => say('The built app did not show the .docx preview.'));

  const file = await report();
  const makePdf = async (when) => {
    await page.goto(`${base}/docs?do=wordpdf`);
    await page.setInputFiles('app-file-drop input[type=file]', { name: 'report.docx', mimeType, buffer: file });
    await page.getByRole('button', { name: 'Make PDF' }).click();
    const link = page.locator('app-word-pdf-panel a[download="report.pdf"]');
    try { await link.waitFor({ timeout: 30000 }); } catch { await say(`Word to PDF gave no PDF ${when}.`); return; }
    const bytes = Buffer.from(await link.evaluate(async (a) => Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer()))));
    const text = await pdfText(bytes);
    for (const want of [...Object.values(WORDS), '1. Scope', 'a) first', 'b) second', '2. Price', 'Cell A', 'Cell B']) if (!text.includes(want)) problems.push(`The PDF made ${when} lacks "${want}". Text: ${JSON.stringify(text)}`);
    if (text.includes('TOPSECRET')) problems.push(`The PDF made ${when} shows hidden text.`);
    const from = bytes.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
    if (from < 0) { problems.push(`The PDF made ${when} has no picture.`); return; }
    const { data, info } = await sharp(bytes.subarray(from), { failOn: 'none' }).raw().toBuffer({ resolveWithObject: true });
    let blue = 0;
    for (let i = 0; i < data.length; i += info.channels) if (data[i + 2] > 120) blue++;
    if (info.width !== 100 || blue > 0) problems.push(`The PDF made ${when} still holds the part of the picture that was cut off (${info.width} px wide, ${blue} blue pixels).`);
  };
  /** Text to PDF. Gives back the text of the PDF, or the error the page shows. */
  const textPdf = async (page, text, family = 'sans') => {
    await page.goto(`${base}/topdf`);
    await page.locator('app-topdf-page textarea').fill(text);
    await page.locator('app-topdf-page select').nth(1).selectOption(family);
    await page.getByRole('button', { name: 'Make PDF' }).click();
    const link = page.locator('app-topdf-page a[download="document.pdf"]');
    const alert = page.locator('app-topdf-page [role=alert]');
    await link.or(alert).first().waitFor({ timeout: 30000 });
    if (await alert.count()) return `Error: ${await alert.textContent()}`;
    return pdfText(Buffer.from(await link.evaluate(async (a) => Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())))));
  };
  const form = await PDFDocument.create();
  form.getForm().createTextField('name').addToPage(form.addPage([300, 100]), { x: 20, y: 40, width: 260, height: 24 });
  const notes = form.getForm().createTextField('notes');
  notes.enableMultiline();
  notes.addToPage(form.getPage(0), { x: 20, y: 5, width: 260, height: 30 });
  const formFile = { name: 'form.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await form.save()) };
  /** Fills in a PDF form. Gives back the text of the PDF, or the error the page shows. */
  const fillForm = async (page, text) => {
    await page.goto(`${base}/pdf?do=fill`);
    await page.locator('button[aria-pressed=true]', { hasText: 'Fill form' }).waitFor();
    await page.setInputFiles('app-pdf-page input[type=file]', formFile);
    await page.locator('app-form-panel input[type=text]').fill(text);
    await page.getByRole('button', { name: 'Fill and save PDF' }).click();
    const link = page.locator('app-pdf-page a[download="filled.pdf"]');
    const alert = page.locator('app-pdf-page [role=alert]');
    await link.or(alert).first().waitFor({ timeout: 30000 });
    if (await alert.count()) return `Error: ${await alert.first().textContent()}`;
    const bytes = await link.evaluate(async (a) => Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())));
    const field = (await PDFDocument.load(Uint8Array.from(bytes))).getForm().getTextField('name');
    return `${field.getText()} ${bytes.length > 150000 ? 'with' : 'without'} font`;
  };
  const checkForm = async (when) => {
    const got = await fillForm(page, WORDS.uk);
    if (got !== `${WORDS.uk} with font`) problems.push(`Fill form ${when} did not fill in Ukrainian: ${got}`);
  };
  /** The longest value: a worker of Chrome has less room for it than the unit tests. */
  const checkLongForm = async () => {
    const long = 'довге слово '.repeat(8400).slice(0, 99999).trim();
    await page.goto(`${base}/pdf?do=fill`);
    await page.locator('button[aria-pressed=true]', { hasText: 'Fill form' }).waitFor();
    await page.setInputFiles('app-pdf-page input[type=file]', formFile);
    await page.locator('app-form-panel textarea').fill(long);
    await page.getByRole('button', { name: 'Fill and save PDF' }).click();
    const link = page.locator('app-pdf-page a[download="filled.pdf"]');
    const alert = page.locator('app-pdf-page [role=alert]');
    await link.or(alert).first().waitFor({ timeout: 60000 });
    if (await alert.count()) { problems.push(`Fill form failed with ${long.length} letters: ${await alert.first().textContent()}`); return; }
    const buffer = Buffer.from(await link.evaluate(async (a) => Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer()))));
    await page.setInputFiles('app-pdf-page input[type=file]', { name: 'long.pdf', mimeType: 'application/pdf', buffer });
    const box = page.locator('app-form-panel textarea');
    await link.waitFor({ state: 'detached' }); // the new file took the place of the old one, and its result
    await box.waitFor({ timeout: 30000 });
    if ((await box.inputValue()) !== long) problems.push(`Fill form did not read back a value of ${long.length} letters.`);
  };
  const checkText = async (when) => {
    const text = await textPdf(page, `${Object.values(WORDS).join('\n\n')}\n\n\`\`\`\n${Object.values(WORDS).join('\n')}\n\`\`\`\n`);
    for (const want of Object.values(WORDS)) if (text.split(want).length !== 3) problems.push(`Text to PDF ${when} lacks "${want}" in the text or in the code. Text: ${JSON.stringify(text)}`);
  };
  await checkForm('online');
  await checkLongForm();
  await makePdf('online');
  await checkText('online');
  // The fonts are cached when the service worker, once in charge, sees them requested.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 60000 });
  await checkForm('with the service worker');
  await makePdf('with the service worker');
  await checkText('with the service worker');
  await until(page, async () => (await fetch('/ngsw/state')).ok && !!(await caches.match(new URL('/index.html', location.href).href)));
  await context.setOffline(true);
  server.closeAllConnections();
  await checkForm('offline');
  await makePdf('offline');
  await checkText('offline');

  // A visitor who goes offline before any font was needed.
  const fresh = await browser.newContext();
  const first = await fresh.newPage();
  first.on('pageerror', (e) => errors.push(e.message));
  await first.addInitScript(() => { localStorage.setItem('morph.tour-banner', 'dismissed'); localStorage.setItem('morph.tour', 'done'); });
  await first.goto(`${base}/`);
  await first.evaluate(() => navigator.serviceWorker.ready);
  await first.reload();
  await first.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 60000 });
  // Every script is saved up front; wait until the last ones are.
  await until(first, async () => {
    const app = (await (await fetch('/ngsw.json')).json()).assetGroups.find((g) => g.name === 'app').urls;
    for (const url of app) if (!(await caches.match(new URL(url, location.href).href, { ignoreVary: true }))) return false;
    return true;
  });
  await fresh.setOffline(true);
  server.closeAllConnections();
  const western = await textPdf(first, 'Größe, café, señal');
  if (!western.includes('Größe, café, señal')) problems.push(`Text to PDF offline without saved fonts did not make a Western European text: ${western}`);
  const westernForm = await fillForm(first, 'Größe, café');
  if (westernForm !== 'Größe, café without font') problems.push(`Fill form offline without the saved font did not fill in a Western European text: ${westernForm}`);
  const ukrainianForm = await fillForm(first, WORDS.uk);
  if (!ukrainianForm.startsWith('Error: The fonts for the PDF could not be loaded.')) problems.push(`Fill form offline without the saved font did not explain what is missing: ${ukrainianForm}`);
  const polish = await textPdf(first, WORDS.pl);
  if (!polish.startsWith('Error: The fonts for the PDF could not be loaded.')) problems.push(`Text to PDF offline without saved fonts did not explain what is missing: ${polish}`);

  // One short PDF online saves every font, also the styles it did not use.
  await fresh.setOffline(false);
  await textPdf(first, WORDS.pl);
  const fontFiles = ['Sans', 'Serif', 'Mono'].flatMap((f) => ['Regular', 'Bold', 'Italic', 'BoldItalic'].map((s) => `/fonts/liberation-2.1.5/Liberation${f}-${s}.ttf`));
  await until(first, async (files) => {
    for (const f of files) if (!(await caches.match(new URL(f, location.href).href, { ignoreVary: true }))) return false;
    return true;
  }, fontFiles).catch(() => problems.push('Text to PDF did not save all the fonts after the first PDF.'));
  await fresh.setOffline(true);
  server.closeAllConnections();
  for (const family of ['sans', 'serif', 'mono']) {
    const styled = await textPdf(first, `# ${WORDS.uk}\n\n**${WORDS.pl}** *${WORDS.tr}* ***${WORDS.pl}***\n\n\`${WORDS.uk}\``, family);
    if (styled.split(WORDS.pl).length !== 3 || styled.split(WORDS.uk).length !== 3 || !styled.includes(WORDS.tr)) problems.push(`Text to PDF offline after one PDF fails in ${family}: ${styled}`);
  }
  if (outside.length) problems.push(`Requests to other sites: ${outside.join(', ')}`);
  if (errors.length) problems.push(`Page errors: ${JSON.stringify(errors)}`);
} finally {
  await browser.close();
  server.close();
}
if (problems.length) throw new Error(problems.join('\n'));
console.log('Docx check passed: the built app previews a .docx and turns one into a PDF, also offline; so does Text to PDF, and PDF forms take Ukrainian.');
