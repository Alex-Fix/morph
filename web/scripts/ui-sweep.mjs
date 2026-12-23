// Visual smoke check: opens every page at desktop, phone and side-panel (400 px) width, in light and dark,
// reports horizontal overflow and saves a screenshot of each.
//
//   node scripts/ui-sweep.mjs <base-url> <out-dir>
//   e.g. serve dist/web/browser on port 5980, then: node scripts/ui-sweep.mjs http://localhost:5980 /tmp/shots
//
// Needs playwright-core (not a project dependency: install it somewhere and set NODE_PATH)
// and a Chrome binary (CHROME=/usr/bin/google-chrome by default).
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const [base = 'http://localhost:4200', out = 'ui-shots'] = process.argv.slice(2);
const routes = ['', 'json', 'csv', 'image', 'photo', 'pdf', 'video', 'hash', 'svg', 'qr', 'ids', 'time', 'color', 'yaml', 'data', 'query', 'openapi', 'datauri', 'curl', 'encode', 'markdown', 'types', 'text', 'docs', 'utils', 'audio', 'imgedit', 'bgremove', 'gen', 'format', 'crypto', 'batch', 'subtitles', 'archive', 'sqlite', 'javascript', 'csharp', 'python', 'sheet', 'topdf', 'privacy', 'offline', 'open', 'shortcuts', 'licences', 'guide', 'feedback', 'no-such-page'];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const problems = [];
// 400 px is the width of the browser side panel (extension), where the narrow layout has to hold too.
for (const [width, scheme] of [[1280, 'light'], [390, 'light'], [400, 'light'], [1280, 'dark'], [390, 'dark']]) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, colorScheme: scheme });
  await ctx.addInitScript(() => { try { localStorage.setItem('morph.tour-banner', 'dismissed'); } catch { /* ignore */ } });
  const page = await ctx.newPage();
  for (const route of routes) {
    const res = await page.goto(`${base}/${route}`, { waitUntil: 'networkidle' }).catch((e) => ({ failed: e.message }));
    if (!res || res.failed || (!res.ok() && route !== 'no-such-page')) { problems.push(`${scheme} ${width}px /${route}: could not load (${res?.failed ?? res?.status()})`); continue; }
    await page.waitForTimeout(250);
    const wide = await page.evaluate(() => {
      const root = document.documentElement;
      const hits = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width && r.right > root.clientWidth + 1 && getComputedStyle(el).position !== 'fixed') hits.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)}`);
        if (hits.length > 3) break;
      }
      return root.scrollWidth > root.clientWidth ? { scroll: root.scrollWidth, client: root.clientWidth, hits } : null;
    });
    if (wide) problems.push(`${scheme} ${width}px /${route}: overflow (${wide.scroll} > ${wide.client}) ${wide.hits.join(' ')}`);
    await page.screenshot({ path: `${out}/${scheme}-${width}-${route || 'home'}.png` });
  }
  await ctx.close();
}
await browser.close();
console.log(problems.join('\n') || 'No horizontal overflow on any page.');
process.exitCode = problems.length ? 1 : 0;
