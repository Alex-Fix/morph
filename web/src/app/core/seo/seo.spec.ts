import { beforeAll, describe, expect, it } from 'vitest';
import * as lib from '../../../../scripts/seo-lib.mjs';
import { GROUPS, TOOLS } from '../tools/tool-registry';
import { HOME_DESCRIPTION, HOME_TITLE, LICENCES_DESCRIPTION, LICENCES_TITLE, FEEDBACK_DESCRIPTION, FEEDBACK_TITLE, GUIDE_DESCRIPTION, GUIDE_TITLE, OFFLINE_DESCRIPTION, OFFLINE_TITLE, SHORTCUTS_DESCRIPTION, SHORTCUTS_TITLE, PRIVACY_DESCRIPTION, PRIVACY_TITLE, seoDescription, seoTitle } from './seo-text';
import { pageMeta } from './seo.service';
import { LANGS } from '../i18n/i18n';
import { OFFER_TEXTS } from '../i18n/language-offer';
import { DICTS } from '../i18n/test-dicts';

// The tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
type Fs = { readFileSync(p: string, enc?: string): any; existsSync(p: string): boolean; readdirSync(p: string): any };
let fs: Fs;
let template = '';
let tools: lib.SeoTool[] = [];
const SITE = 'https://morph.example';
const read = (p: string) => fs.readFileSync(p, 'utf8') as string;

beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
  template = read('src/index.html');
  tools = lib.parseTools(read('src/app/core/tools/tool-registry.ts'));
});

describe('build script and app agree', () => {
  it('reads every tool of the registry', () => {
    expect(tools.map((t) => t.id)).toEqual(TOOLS.map((t) => t.id));
    for (const t of TOOLS) {
      const p = tools.find((x) => x.id === t.id)!;
      expect([p.name, p.group, p.description, p.ready]).toEqual([t.name, t.group, t.description, t.ready]);
    }
  });
  it('uses the same wording', () => {
    expect([lib.HOME_TITLE, lib.HOME_DESCRIPTION, lib.PRIVACY_TITLE, lib.PRIVACY_DESCRIPTION, lib.FEEDBACK_TITLE, lib.FEEDBACK_DESCRIPTION, lib.GUIDE_TITLE, lib.GUIDE_DESCRIPTION, lib.OFFLINE_TITLE, lib.OFFLINE_DESCRIPTION, lib.SHORTCUTS_TITLE, lib.SHORTCUTS_DESCRIPTION, lib.LICENCES_TITLE, lib.LICENCES_DESCRIPTION]).toEqual([HOME_TITLE, HOME_DESCRIPTION, PRIVACY_TITLE, PRIVACY_DESCRIPTION, FEEDBACK_TITLE, FEEDBACK_DESCRIPTION, GUIDE_TITLE, GUIDE_DESCRIPTION, OFFLINE_TITLE, OFFLINE_DESCRIPTION, SHORTCUTS_TITLE, SHORTCUTS_DESCRIPTION, LICENCES_TITLE, LICENCES_DESCRIPTION]);
    for (const t of TOOLS) {
      expect(lib.seoTitle(t.name)).toBe(seoTitle(t.name));
      expect(lib.seoDescription(t.description)).toBe(seoDescription(t.description));
    }
  });
});

describe('titles and descriptions', () => {
  it('stay a good length and are unique', () => {
    const titles = new Set<string>();
    const descriptions = new Set<string>();
    for (const t of TOOLS.filter((x) => x.ready)) {
      const m = pageMeta(`/${t.id}`);
      expect(m.title.length, m.title).toBeLessThanOrEqual(65);
      expect(m.description.length, t.id).toBeGreaterThanOrEqual(60);
      expect(m.description.length, t.id).toBeLessThanOrEqual(200);
      titles.add(m.title);
      descriptions.add(m.description);
    }
    expect(titles.size).toBe(TOOLS.filter((x) => x.ready).length);
    expect(descriptions.size).toBe(titles.size);
  });
  it('every tool group has a chosen schema.org category', () => {
    expect(Object.keys(lib.CATEGORIES).sort()).toEqual([...GROUPS].sort());
    expect(lib.category('Developer')).toBe('DeveloperApplication');
    expect(lib.category('Photos and images')).toBe('MultimediaApplication');
  });
  it('fall back to the home wording for the home page, privacy and unknown paths', () => {
    expect(pageMeta('/').title).toBe(HOME_TITLE);
    expect(pageMeta('/nope?x=1').title).toBe(HOME_TITLE);
    expect(pageMeta('/privacy').title).toBe(PRIVACY_TITLE);
    expect(pageMeta('/json#top').title).toContain('JSON formatter');
  });
});

describe('static pages', () => {
  const pages = () => [
    { kind: 'home' as const, tools },
    ...tools.filter((t) => t.ready).map((tool) => ({ kind: 'tool' as const, tool, tools })),
    { kind: 'privacy' as const, tools },
    { kind: 'feedback' as const, tools },
    { kind: 'guide' as const, tools },
    { kind: 'offline' as const, tools },
    { kind: 'shortcuts' as const, tools },
    { kind: 'licences' as const, tools },
  ];
  it('each has one h1, one title, one description, a canonical and valid JSON-LD', () => {
    for (const p of pages()) {
      const html = lib.renderPage(template, { ...p, site: SITE });
      const label = p.kind === 'tool' ? p.tool.id : p.kind;
      expect(html.match(/<h1>/g)?.length, label).toBe(1);
      expect(html.match(/<title>/g)?.length, label).toBe(1);
      expect(html.match(/<meta name="description"/g)?.length, label).toBe(1);
      expect(html.match(/<link rel="canonical"/g)?.length, label).toBe(1);
      expect(html).toContain('<app-root><div style="position:absolute');
      for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) expect(() => JSON.parse(m[1]), label).not.toThrow();
    }
  });
  it('tool pages name the tool and link home', () => {
    const t = tools.find((x) => x.id === 'pdf')!;
    const html = lib.renderPage(template, { kind: 'tool', tool: t, tools, site: SITE });
    expect(html).toContain(`<title>${lib.esc(lib.seoTitle(t.name))}</title>`);
    expect(html).toContain('<link rel="canonical" href="https://morph.example/pdf" />');
    expect(html).toContain('<h1>PDF tools</h1>');
    expect(html).toContain('<a href="/">All Morph tools</a>');
    expect(html).toContain('property="og:image" content="https://morph.example/og-image.png"');
  });
  it('the home page lists and links every ready tool', () => {
    const html = lib.renderPage(template, { kind: 'home', tools, site: SITE });
    for (const t of tools.filter((x) => x.ready)) expect(html, t.id).toContain(`<a href="/${t.id}">`);
    expect(html).toContain('"@type":"ItemList"');
  });
  it('without a site address there are no absolute URLs, but the page is still complete', () => {
    const html = lib.renderPage(template, { kind: 'tool', tool: tools[0], tools });
    expect(html).not.toContain('rel="canonical"');
    expect(html).not.toContain('og:image');
    expect(html).toContain('name="twitter:card" content="summary"');
  });
  it('treats $ in text literally and writes no breadcrumb without a site address', () => {
    const odd = { id: 'x', name: "Cost $& more $' $` $$", group: 'Data', description: "Price $& and $' tricks.", ready: true };
    const html = lib.renderPage(template, { kind: 'tool', tool: odd, tools: [odd], site: SITE });
    expect(html.match(/<\/head>/g)?.length).toBe(1);
    expect(html.match(/<title>/g)?.length).toBe(1);
    expect(html).toContain("<title>Cost $&amp; more $' $` $$ online");
    expect(lib.renderPage(template, { kind: 'tool', tool: odd, tools: [odd] })).not.toContain('BreadcrumbList');
    expect(JSON.stringify(lib.jsonLdTool(odd, SITE))).toContain('BreadcrumbList');
  });
  it('detects tools it cannot read', () => {
    const src = "{ id: 'a', name: 'A', group: 'Data', description: 'ready: true tricks', glyph: 'A', color: '#000', ready: false },\n{ id: 'b',\n name: 'B' },";
    expect(lib.countToolLines(src)).toBe(2);
    expect(lib.parseTools(src)).toEqual([{ id: 'a', name: 'A', group: 'Data', description: 'ready: true tricks', ready: false }]);
  });
  it('hides the fallback from assistive technology and focus', () => {
    expect(lib.renderPage(template, { kind: 'home', tools, site: SITE })).toMatch(/<div style="position:absolute[^"]*" inert aria-hidden="true">/);
  });
  it('escapes text so a tool name cannot break out of the markup', () => {
    const evil = { id: 'x', name: '<script>alert(1)</script> & "q"', group: 'Data', description: '</script><b>x</b>', ready: true };
    const html = lib.renderPage(template, { kind: 'tool', tool: evil, tools: [evil], site: SITE });
    expect(html).not.toContain('<script>alert');
    expect(html).not.toMatch(/<b>x<\/b>/);
    const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1];
    expect(ld).not.toContain('</script');
    expect(JSON.parse(ld)['@graph'][0].name).toBe(evil.name);
  });
});

describe('sitemap, robots and llms.txt', () => {
  it('list every ready tool', () => {
    const sitemap = lib.sitemapXml(tools, SITE)!;
    const llms = lib.llmsTxt(tools, SITE);
    const full = lib.llmsFullTxt(tools, SITE);
    for (const t of tools.filter((x) => x.ready)) {
      expect(sitemap).toContain(`<loc>${SITE}/${t.id}</loc>`);
      expect(llms).toContain(`(${SITE}/${t.id})`);
      expect(full).toContain(`URL: ${SITE}/${t.id}`);
    }
    expect(sitemap).toContain(`<loc>${SITE}/</loc>`);
    for (const p of ['guide', 'offline', 'shortcuts', 'privacy', 'licences']) expect(sitemap).toContain(`<loc>${SITE}/${p}</loc>`);
    expect(sitemap).not.toContain('/feedback');
    expect(llms).toContain(`(${SITE}/guide)`);
    expect(llms.startsWith('# Morph\n\n> ')).toBe(true);
  });
  it('every route has a static page, because the host answers 404 for anything else', () => {
    const routes = [...read('src/app/app.routes.ts').matchAll(/path: '([^']+)'/g)].map((m) => m[1]).filter((p) => p !== '**');
    const pages = new Set([...tools.filter((t) => t.ready).map((t) => t.id), 'privacy', 'feedback', 'guide', 'offline', 'shortcuts', 'licences', 'open']);
    for (const r of routes) expect(pages.has(r), `route "${r}" has no static page; add it to scripts/seo.mjs`).toBe(true);
  });
  it('has a not-found page that search engines skip and that needs no script', () => {
    const html = lib.notFoundHtml();
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain('<title>Page not found · Morph</title>');
    expect(html).toContain('href="/"');
    expect(html).not.toMatch(/<script/i);
  });
  it('need the site address for the sitemap only', () => {
    expect(lib.sitemapXml(tools, undefined)).toBeNull();
    expect(lib.robotsTxt()).toBe('User-agent: *\nAllow: /\nDisallow: /api/\n');
    expect(lib.robotsTxt(SITE)).toContain(`Sitemap: ${SITE}/sitemap.xml`);
    expect(lib.llmsTxt(tools)).toContain('](/json)');
  });
});

describe('icons and manifest', () => {
  const pub = (p: string) => `public/${p}`;
  const pngSize = (p: string) => {
    const b = fs.readFileSync(pub(p));
    expect(b.subarray(1, 4).toString()).toBe('PNG');
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  };
  it('every icon the page and manifest point to exists with the declared size', () => {
    for (const m of template.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*href="([^"]+)"[^>]*>/g)) expect(fs.existsSync(pub(m[1])), m[1]).toBe(true);
    const manifest = JSON.parse(read(pub('manifest.webmanifest')));
    expect(manifest.lang).toBe('en');
    for (const i of manifest.icons as { src: string; sizes: string }[]) {
      const [w, h] = i.sizes.split('x').map(Number);
      expect(pngSize(i.src), i.src).toEqual([w, h]);
    }
    for (const m of template.matchAll(/<link rel="icon" type="image\/png" sizes="(\d+)x(\d+)" href="([^"]+)"/g)) expect(pngSize(m[3])).toEqual([Number(m[1]), Number(m[2])]);
    expect(pngSize('icons/apple-touch-icon.png')).toEqual([180, 180]);
  });
  it('favicon.ico holds 16, 32 and 48 pixel images and the svg scales', () => {
    const ico = fs.readFileSync(pub('favicon.ico'));
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + 16 * i]);
    expect(sizes).toEqual([16, 32, 48]);
    expect(read(pub('favicon.svg'))).toContain('viewBox="0 0 512 512"');
  });
  it('the svg icon is listed last so browsers prefer it, and the .ico is not "any"', () => {
    const icons = [...template.matchAll(/<link rel="icon"[^>]*>/g)].map((m) => m[0]);
    expect(icons[icons.length - 1]).toContain('favicon.svg');
    expect(icons.find((i) => i.includes('favicon.ico'))).not.toContain('sizes="any"');
  });
  it('a 96x96 png icon is declared for search results', () => {
    expect(template).toContain('<link rel="icon" type="image/png" sizes="96x96" href="icons/favicon-96.png" />');
    expect(pngSize('icons/favicon-96.png')).toEqual([96, 96]);
  });
  it('the social image exists at 1200x630', () => {
    expect(pngSize('og-image.png')).toEqual([1200, 630]);
    expect(fs.readFileSync(pub('og-image.png')).length).toBeLessThan(300_000);
  });
});

describe('SeoService', () => {
  it('updates the tags and canonical link when the page changes', async () => {
    const { TestBed } = await import('@angular/core/testing');
    const { SeoService } = await import('./seo.service');
    const link = document.createElement('link');
    link.rel = 'canonical';
    link.href = 'https://morph.example/';
    document.head.appendChild(link);
    try {
      TestBed.resetTestingModule();
      const seo = TestBed.inject(SeoService);
      await seo.apply('/pdf?x=1#top');
      const meta = (sel: string) => document.querySelector<HTMLMetaElement>(sel)?.content;
      expect(meta('meta[name="description"]')).toContain('Merge, split, sign or shrink a PDF');
      expect(meta('meta[property="og:title"]')).toBe(seoTitle('PDF tools'));
      expect(meta('meta[property="og:url"]')).toBe('https://morph.example/pdf');
      expect(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href).toBe('https://morph.example/pdf');
      expect(document.querySelectorAll('link[rel="alternate"][hreflang]').length).toBe(LANGS.length + 1);
      expect(document.querySelector<HTMLLinkElement>('link[hreflang="pl"]')!.href).toBe('https://morph.example/pl/pdf');
      expect(document.querySelector<HTMLLinkElement>('link[hreflang="x-default"]')!.href).toBe('https://morph.example/pdf');
      await seo.apply('/who-knows');
      expect(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href).toBe('https://morph.example/');
      expect(meta('meta[property="og:title"]')).toBe(HOME_TITLE);
    } finally {
      link.remove();
    }
  });
});

describe('translated SEO texts', () => {
  const dir = 'src/app/core/seo/lang';
  const files = () => (fs.readdirSync(dir) as string[]).filter((f) => f.endsWith('.json')).sort();
  it('exist for every language the app offers', () => {
    expect(files().map((f) => f.slice(0, -5))).toEqual(LANGS.filter((l) => l.id !== 'en').map((l) => l.id).sort());
  });
  it('cover every tool and page, with sensible lengths, and agree with the interface dictionaries', () => {
    for (const f of files()) {
      const code = f.slice(0, -5) as 'pl' | 'uk' | 'de' | 'es' | 'fr' | 'pt' | 'it' | 'tr';
      const d = JSON.parse(read(`${dir}/${f}`)) as import('./seo-lang').SeoLangData;
      expect(Object.keys(d.tools).sort(), code).toEqual(TOOLS.filter((t) => t.ready).map((t) => t.id).sort());
      for (const t of TOOLS.filter((x) => x.ready)) {
        expect(d.tools[t.id].name, `${code} ${t.id}`).toBe(DICTS[code]![t.name]);
        expect(d.tools[t.id].description.length, `${code} ${t.id}`).toBeGreaterThan(20);
        const m = pageMeta(`/${t.id}`, d);
        expect(m.title.length, m.title).toBeLessThanOrEqual(75);
        expect(m.description.length, m.description).toBeLessThanOrEqual(240);
      }
      for (const k of ['home', 'privacy', 'feedback', 'offline', 'guide', 'shortcuts', 'licences']) {
        expect(d.pages[k].title.length, `${code} ${k}`).toBeGreaterThan(5);
        expect(d.pages[k].description.length, `${code} ${k}`).toBeGreaterThan(40);
      }
      expect(d.htmlLang.split('-')[0]).toBe(code);
    }
  });
  it('write translated static pages with hreflang alternates and a prefixed canonical', () => {
    const d = JSON.parse(read(`${dir}/pl.json`));
    const html = lib.renderPage(template, { kind: 'tool', tool: tools.find((t) => t.id === 'json')!, tools, site: SITE, lang: { code: 'pl', data: d }, langs: ['de', 'pl', 'uk'] });
    expect(html).toContain('<html lang="pl"');
    expect(html).toContain('<link rel="canonical" href="https://morph.example/pl/json" />');
    expect(html).toContain('hreflang="x-default" href="https://morph.example/json"');
    expect(html).toContain('hreflang="uk" href="https://morph.example/uk/json"');
    expect(html.match(/<h1>/g)?.length).toBe(1);
    const home = lib.renderPage(template, { kind: 'home', tools, site: SITE, lang: { code: 'de', data: JSON.parse(read(`${dir}/de.json`)) }, langs: ['de'] });
    expect(home).toContain('<link rel="canonical" href="https://morph.example/de/" />');
    expect(home).toContain('href="/de/json"');
  });
  it('do not hold the bar that offers another language', () => {
    const home = lib.renderPage(template, { kind: 'home', tools, site: SITE, langs: [] });
    expect(home).not.toContain('app-language-offer');
    for (const t of Object.values(OFFER_TEXTS)) expect(home).not.toContain(t.view);
  });
  it('list every language in the sitemap with alternates', () => {
    const x = lib.sitemapXml(tools, SITE, ['de', 'pl', 'uk'])!;
    expect(x).toContain('<loc>https://morph.example/pl/json</loc>');
    expect(x).toContain('hreflang="de" href="https://morph.example/de/"');
    expect(x).toContain('xmlns:xhtml');
  });
});
