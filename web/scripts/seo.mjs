// Runs after `ng build`. Writes a static HTML page per tool plus sitemap, robots and llms files into dist.
// SITE_URL (for example https://morph.example) is the public origin; without it canonical URLs and the sitemap are skipped.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { llmsFullTxt, llmsTxt, parseTools, renderPage, robotsTxt, sitemapXml } from './seo-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'web', 'browser');
const site = (process.env.SITE_URL ?? '').trim().replace(/\/+$/, '') || undefined;
if (site && !/^https?:\/\/[^\s/]+$/.test(site)) throw new Error(`SITE_URL must be an origin like https://example.com, got "${site}"`);

const tools = parseTools(readFileSync(join(root, 'src/app/core/tools/tool-registry.ts'), 'utf8'));
if (tools.length < 5) throw new Error(`Found only ${tools.length} tools in the registry; the parser may be out of date.`);
const template = readFileSync(join(dist, 'index.html'), 'utf8');
const write = (rel, text) => {
  const file = join(dist, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

write('index.html', renderPage(template, { kind: 'home', tools, site }));
for (const tool of tools.filter((t) => t.ready)) write(`${tool.id}/index.html`, renderPage(template, { kind: 'tool', tool, tools, site }));
write('privacy/index.html', renderPage(template, { kind: 'privacy', tools, site }));
write('robots.txt', robotsTxt(site));
write('llms.txt', llmsTxt(tools, site));
write('llms-full.txt', llmsFullTxt(tools, site));
const sitemap = sitemapXml(tools, site, new Date().toISOString().slice(0, 10));
if (sitemap) write('sitemap.xml', sitemap);
console.log(`SEO: wrote ${tools.filter((t) => t.ready).length} tool pages, robots.txt, llms.txt${sitemap ? ', sitemap.xml' : ''}.`);
if (!site) console.warn('SEO: SITE_URL is not set, so canonical URLs, Open Graph URLs and sitemap.xml were skipped. Set it for the deploy build.');
