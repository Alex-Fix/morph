import { beforeAll, describe, expect, it } from 'vitest';
import * as lib from '../../../../scripts/seo-lib.mjs';
import { TOOLS } from '../tools/tool-registry';
import { HOME_DESCRIPTION, HOME_TITLE, PRIVACY_DESCRIPTION, PRIVACY_TITLE, seoDescription, seoTitle } from './seo-text';
import { pageMeta } from './seo.service';

// The tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
type Fs = { readFileSync(p: string, enc?: string): any; existsSync(p: string): boolean };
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
    expect([lib.HOME_TITLE, lib.HOME_DESCRIPTION, lib.PRIVACY_TITLE, lib.PRIVACY_DESCRIPTION]).toEqual([HOME_TITLE, HOME_DESCRIPTION, PRIVACY_TITLE, PRIVACY_DESCRIPTION]);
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
    expect(html).toContain('<h1>PDF merge &amp; split</h1>');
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
    const sitemap = lib.sitemapXml(tools, SITE, '2026-01-01')!;
    const llms = lib.llmsTxt(tools, SITE);
    const full = lib.llmsFullTxt(tools, SITE);
    for (const t of tools.filter((x) => x.ready)) {
      expect(sitemap).toContain(`<loc>${SITE}/${t.id}</loc>`);
      expect(llms).toContain(`(${SITE}/${t.id})`);
      expect(full).toContain(`URL: ${SITE}/${t.id}`);
    }
    expect(sitemap).toContain(`<loc>${SITE}/</loc>`);
    expect(llms.startsWith('# Morph\n\n> ')).toBe(true);
  });
  it('need the site address for the sitemap only', () => {
    expect(lib.sitemapXml(tools, undefined, '2026-01-01')).toBeNull();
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
  it('the social image exists at 1200x630', () => {
    expect(pngSize('og-image.png')).toEqual([1200, 630]);
    expect(fs.readFileSync(pub('og-image.png')).length).toBeLessThan(300_000);
  });
});
