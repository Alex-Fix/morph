import { beforeAll, describe, expect, it } from 'vitest';
import type { Lang } from '../i18n/i18n';
import { contrast, parseColor } from '../../tools/color/color';
import { DICTS } from '../i18n/test-dicts';
import { JOBS } from '../search/jobs';
import { GROUPS, TOOLS, TOOLS_BY_GROUP } from './tool-registry';

// The tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
type Fs = { readFileSync(p: string, enc: string): string };
let fs: Fs;
beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
});

describe('tool names', () => {
  it('are the heading of the tool page', () => {
    for (const t of TOOLS) {
      const html = fs.readFileSync(`src/app/tools/${t.id}/${t.id}-page.html`, 'utf8');
      expect([...html.matchAll(/<h1[^>]*>(.*?)<\/h1>/gs)].map((m) => m[1]), t.id).toEqual([`{{ i18n.t('${t.name}') }}`]);
    }
  });
  it('stand where styles.scss makes room for the Help button on phones', () => {
    for (const t of TOOLS) {
      const html = fs.readFileSync(`src/app/tools/${t.id}/${t.id}-page.html`, 'utf8').replace(/<!--.*?-->/gs, '').trim();
      expect(html, t.id).toMatch(/^(<h1>|<header class="head">\s*(<div>\s*)?<h1>)/);
    }
  });
  it('are short, and never the text of a job link, in any language (search would show it twice)', () => {
    for (const t of TOOLS) expect(t.name.length, t.name).toBeLessThanOrEqual(32);
    for (const lang of Object.keys(DICTS) as Lang[]) {
      const say = (s: string) => (DICTS[lang]?.[s] ?? s).toLowerCase();
      const labels = new Set(JOBS.map((j) => say(j.label)));
      expect(TOOLS.map((t) => say(t.name)).filter((n) => labels.has(n)), lang).toEqual([]);
      expect(new Set(TOOLS.map((t) => say(t.name))).size, lang).toBe(TOOLS.length);
    }
  });
  it('have a description of 60 to 200 characters (developer tools may be shorter)', () => {
    for (const t of TOOLS) {
      if (t.group !== 'Developer') expect(t.description.length, t.id).toBeGreaterThanOrEqual(60);
      expect(t.description.length, t.id).toBeLessThanOrEqual(200);
    }
  });
});

describe('tool icons', () => {
  it('are readable: white on the tile colour has a contrast of at least 4.5:1', () => {
    const low = TOOLS.filter((t) => contrast(parseColor('#ffffff'), parseColor(t.color)).ratio < 4.5).map((t) => `${t.id} ${t.color}`);
    expect(low).toEqual([]);
  });
});

describe('tool groups', () => {
  it('each have a tool, and stand together in the order of GROUPS', () => {
    for (const g of TOOLS_BY_GROUP) expect(g.tools.length, g.name).toBeGreaterThan(0);
    expect(TOOLS.map((t) => t.group).filter((g, i, all) => g !== all[i - 1])).toEqual([...GROUPS]);
    expect(TOOLS_BY_GROUP.flatMap((g) => g.tools)).toEqual(TOOLS);
  });
});
