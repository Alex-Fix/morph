import { describe, expect, it } from 'vitest';
import type { Lang } from '../i18n/i18n';
import { DICTS } from '../i18n/test-dicts';
import { TOOLS } from '../tools/tool-registry';
import { COMMON_UNITS, DEGREE_KEY, JOIN_KEY, unitKey } from '../units/conversion';
import { ALIASES } from './aliases';
import { JOBS } from './jobs';
import { split } from './match';
import { buildIndex, find, jobUrl } from './search';
import { TABS, TabTool, tabLabels, tabList } from './tabs';

const CODES = (Object.keys(DICTS) as Lang[]).filter((l) => l !== 'en');
/** Tools that need translated search words of their own (`search:tool:<tool id>`): those without a job, the video tool, because no job makes a video smaller, the C# tool, because its job needs the name of the language, and the spreadsheet tool, so that "open excel" does not give the CSV editor first. */
const WORD_TOOLS = TOOLS.filter((t) => ['video', 'csharp', 'sheet'].includes(t.id) || !JOBS.some((j) => j.tool === t.id)).map((t) => t.id);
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
      for (const id of ['photo-resize', 'audio-extract', 'audio-speech', 'video-trim']) expect(split(d[`search:${id}:must`] ?? '').length, `${code}: ${id}`).toBeGreaterThan(2);
      const known = new Set(['search:filler', JOIN_KEY, DEGREE_KEY, ...Object.values(COMMON_UNITS).flat().map(unitKey), ...WORD_TOOLS.map((id) => `search:tool:${id}`), ...JOBS.flatMap((j) => [`search:${j.id}`, `search:${j.id}:must`])]);
      expect(Object.keys(d).filter((k) => k.startsWith('search:') && !known.has(k)), code).toEqual([]);
    }
  });
  it('has search words in every language for every tool without a job, and for the video, C# and spreadsheet tools', () => {
    expect(WORD_TOOLS).toEqual(expect.arrayContaining(['bgremove', 'csharp', 'image', 'qr', 'sheet', 'video']));
    for (const code of CODES) for (const id of WORD_TOOLS) expect(split(DICTS[code]![`search:tool:${id}`] ?? '').length, `${code}: ${id}`).toBeGreaterThan(4);
  });
  it('does not claim the image converter takes HEIC', () => {
    expect(ALIASES['image']).not.toContain('heic');
    for (const code of CODES) expect(DICTS[code]!['search:tool:image'], code).not.toContain('heic');
  });
  it.each([['de', 'excel öffnen'], ['es', 'abrir excel'], ['fr', 'ouvrir excel'], ['it', 'aprire excel'], ['pl', 'otworzyć excel'], ['pt', 'abrir excel'], ['tr', 'excel aç'], ['uk', 'відкрити excel']] as const)('%s: "%s" lists the spreadsheet tool before the CSV editor, which cannot open .xlsx', (code, q) => {
    expect(split(DICTS[code]!['search:tool:csv'])).not.toContain('excel');
    const tools = find(buildIndex((x) => DICTS[code]?.[x] ?? x), q, NONE).tools.map((t) => t.id);
    expect(tools[0]).toBe('sheet');
    const csv = find(buildIndex((x) => DICTS[code]?.[x] ?? x), q.replace('excel', 'csv'), NONE).tools.map((t) => t.id);
    expect(csv[0]).toBe('csv');
  });
  it.each([['en', 'run code'], ['de', 'code ausführen'], ['es', 'ejecutar código'], ['fr', 'exécuter du code'], ['it', 'eseguire codice'], ['pl', 'uruchomić kod'], ['pt', 'executar código'], ['tr', 'kod çalıştır'], ['uk', 'запустити код']] as const)('%s: "%s" lists all three sandboxes', (code, q) => {
    const tools = find(buildIndex((x) => DICTS[code]?.[x] ?? x), q, NONE).tools.map((t) => t.id);
    expect(tools.slice(0, 3).sort()).toEqual(['csharp', 'javascript', 'python']);
  });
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
  it.each(['en', ...CODES] as const)('%s: the PDF and photo tool buttons lead to a job on that tab', (code) => {
    const t = (x: string) => DICTS[code]?.[x] ?? x;
    const index = buildIndex(t);
    const missing: string[] = [];
    // "Text & images" is too general for a job link, and the Turkish "Düzenle" is in the name of the CSV tool. Both still find the tool.
    const general = [t('Text & images'), 'Düzenle'];
    for (const tool of ['pdf', 'photo'] as const) for (const tab of tabList(tool)) {
      const q = t(tab.label);
      if (!general.includes(q) && !find(index, q, NONE).jobs.some((j) => j.tool === tool && j.mode === tab.id)) missing.push(`${tool} ${q}: ${find(index, q, NONE).jobs.map((j) => j.id)}`);
    }
    expect(missing).toEqual([]);
  });
});
