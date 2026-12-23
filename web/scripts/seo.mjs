// Runs after `ng build`. Writes a static HTML page per tool plus sitemap, robots and llms files into dist.
// SITE_URL (for example https://morph.example) is the public origin; without it canonical URLs and the sitemap are skipped.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { countToolLines, llmsFullTxt, llmsTxt, notFoundHtml, parseTools, renderPage, robotsTxt, sitemapXml } from './seo-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist', 'web', 'browser');
const site = (process.env.SITE_URL ?? '').trim().replace(/\/+$/, '') || undefined;
if (site && !/^https?:\/\/[^\s/]+$/.test(site)) throw new Error(`SITE_URL must be an origin like https://example.com, got "${site}"`);

const registry = readFileSync(join(root, 'src/app/core/tools/tool-registry.ts'), 'utf8');
const tools = parseTools(registry);
if (tools.length === 0 || tools.length !== countToolLines(registry)) throw new Error(`Read ${tools.length} of ${countToolLines(registry)} tools from tool-registry.ts. Keep each tool on one line with single-quoted id, name, group and description, or update scripts/seo-lib.mjs.`);
const template = readFileSync(join(dist, 'index.html'), 'utf8');
const write = (rel, text) => {
  const file = join(dist, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};

// Translated pages: one data file per language (src/app/core/seo/lang/<code>.json), written under /<code>/.
const langDir = join(root, 'src/app/core/seo/lang');
const langData = Object.fromEntries(readdirSync(langDir).filter((f) => f.endsWith('.json')).sort().map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(langDir, f), 'utf8'))]));
const langs = Object.keys(langData);
const kinds = ['privacy', 'feedback', 'offline', 'shortcuts', 'guide', 'licences'];
for (const lang of [undefined, ...langs]) {
  const px = lang ? `${lang}/` : '';
  const ctx = { tools, site, langs, lang: lang ? { code: lang, data: langData[lang] } : undefined };
  write(`${px}index.html`, renderPage(template, { kind: 'home', ...ctx }));
  for (const tool of tools.filter((t) => t.ready)) write(`${px}${tool.id}/index.html`, renderPage(template, { kind: 'tool', tool, ...ctx }));
  for (const kind of kinds) write(`${px}${kind}/index.html`, renderPage(template, { kind, ...ctx }));
}
// "Open with": reached by dropping, opening or sharing a file or text, never a landing page, so crawlers skip it.
write('open/index.html', template.replace('</head>', '<meta name="robots" content="noindex"></head>'));
for (const lang of langs) write(`${lang}/open/index.html`, template.replace('</head>', '<meta name="robots" content="noindex"></head>').replace('<html lang="en"', `<html lang="${lang}"`));
write('404.html', notFoundHtml());
write('robots.txt', robotsTxt(site));
write('llms.txt', llmsTxt(tools, site));
write('llms-full.txt', llmsFullTxt(tools, site));
const sitemap = sitemapXml(tools, site, langs);
if (sitemap) write('sitemap.xml', sitemap);
console.log(`SEO: wrote ${tools.filter((t) => t.ready).length} tool pages, robots.txt, llms.txt${sitemap ? ', sitemap.xml' : ''}.`);
if (!site) console.warn('SEO: SITE_URL is not set, so canonical URLs, Open Graph URLs and sitemap.xml were skipped. Set it for the deploy build.');
