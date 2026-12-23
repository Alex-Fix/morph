import { describe, expect, it } from 'vitest';
import type { Lang } from '../i18n/i18n';
import { DICTS } from '../i18n/test-dicts';
import { TOOLS } from '../tools/tool-registry';
import { ALIASES } from './aliases';
import { JOBS } from './jobs';
import { split } from './match';
import { buildIndex, find, jobUrl } from './search';
import { TABS, TabTool, tabLabels, tabList } from './tabs';

const CODES = (Object.keys(DICTS) as Lang[]).filter((l) => l !== 'en');
const NONE = { recent: [], favorites: [] };

describe('job list', () => {
  it('has unique ids and labels', () => {
    expect(new Set(JOBS.map((j) => j.id)).size).toBe(JOBS.length);
    expect(new Set(JOBS.map((j) => j.label)).size).toBe(JOBS.length);
  });
  it('points at a ready tool and one of its tabs', () => {
    for (const j of JOBS) {
      expect(TOOLS.some((t) => t.id === j.tool && t.ready), j.id).toBe(true);
      const tabs = Object.hasOwn(TABS, j.tool) ? tabList(j.tool as TabTool).map((t) => t.id as string) : [];
      expect(tabs.length ? tabs : [undefined], j.id).toContain(j.mode);
      expect(jobUrl(j)).toBe(tabs.length ? `/${j.tool}?do=${j.mode}` : `/${j.tool}`);
    }
  });
  it('has the words a job cannot do without among its search words', () => {
    for (const j of JOBS) for (const w of split((j.must ?? []).join(' '))) expect(split(j.words), `${j.id}: ${w}`).toContain(w);
  });
  it('covers every tab of the first tools with a real job', () => {
    for (const tool of Object.keys(TABS) as TabTool[]) for (const tab of tabList(tool)) expect(JOBS.some((j) => j.tool === tool && j.mode === tab.id && !j.gap), `${tool} ${tab.id}`).toBe(true);
  });
  it('has a label and search words in every language, and filler', () => {
    for (const code of CODES) {
      const d = DICTS[code]!;
      expect(split(d['search:filler'] ?? '').length, code).toBeGreaterThan(5);
      for (const j of JOBS) {
        expect(d[j.label], `${code}: ${j.label}`).toBeTruthy();
        expect(d[j.label], `${code}: ${j.label}`).not.toBe(j.label);
        expect(split(d[`search:${j.id}`] ?? '').length, `${code}: ${j.id}`).toBeGreaterThan(1);
      }
      for (const j of JOBS) {
        const own = split(d[`search:${j.id}:must`] ?? '');
        const all = split(d[`search:${j.id}`] ?? '');
        for (const w of own) expect(all, `${code}: ${j.id}: ${w}`).toContain(w);
        if (own.length) expect(j.must, j.id).toBeDefined();
      }
      for (const id of ['photo-resize', 'audio-extract', 'audio-speech', 'gap-trim-video']) expect(split(d[`search:${id}:must`] ?? '').length, `${code}: ${id}`).toBeGreaterThan(2);
      const known = new Set(['search:filler', ...JOBS.flatMap((j) => [`search:${j.id}`, `search:${j.id}:must`])]);
      expect(Object.keys(d).filter((k) => k.startsWith('search:') && !known.has(k)), code).toEqual([]);
    }
  });
  it('does not claim the image converter takes HEIC', () => expect(ALIASES['image']).not.toContain('heic'));
  it('addresses the reader as "Sie" in German', () => {
    for (const j of JOBS) expect(DICTS.de![j.label]).not.toMatch(/\b(du|dein\w*|dir|dich)\b/i);
  });
});

describe('tab buttons', () => {
  it.each(['en', ...CODES] as const)('%s: the text on every tab button finds its tool', (code) => {
    const t = (x: string) => DICTS[code]?.[x] ?? x;
    const index = buildIndex(t);
    for (const tool of Object.keys(TABS)) for (const label of tabLabels(tool)) {
      for (const q of [label, t(label)]) expect(find(index, q, NONE).tools.map((x) => x.id), `${tool}: ${q}`).toContain(tool);
    }
  });
  it.each(['en', ...CODES] as const)('%s: the PDF and Image toolkit buttons lead to a job on that tab', (code) => {
    const t = (x: string) => DICTS[code]?.[x] ?? x;
    const index = buildIndex(t);
    const missing: string[] = [];
    // "Text & images" is too general for a job link, and the Turkish "Düzenle" starts the name of the image editor. Both still find the tool.
    const general = [t('Text & images'), 'Düzenle'];
    for (const tool of ['pdf', 'photo'] as const) for (const tab of tabList(tool)) {
      const q = t(tab.label);
      if (!general.includes(q) && !find(index, q, NONE).jobs.some((j) => j.tool === tool && j.mode === tab.id)) missing.push(`${tool} ${q}: ${find(index, q, NONE).jobs.map((j) => j.id)}`);
    }
    expect(missing).toEqual([]);
  });
});
