import { describe, expect, it } from 'vitest';
import { buildIndex } from '../search/search';
import { TOOLS } from '../tools/tool-registry';
import { allItems, MAX_RESULTS, search } from './palette-items';
import { shortcutLabel as sl } from '../platform/mac';

const items = allItems();
const index = buildIndex();
const ids = (q: string, recent: string[] = [], favorites: string[] = []) => search(index, q, { recent, favorites }).map((i) => i.id);

describe('palette search', () => {
  it('has an item for every ready tool, page and the tour', () => {
    for (const t of TOOLS.filter((x) => x.ready)) expect(items.some((i) => i.id === `tool:${t.id}`), t.id).toBe(true);
    expect(items.some((i) => i.url === '/offline')).toBe(true);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });
  it('ranks name matches first', () => {
    expect(ids('json')[0]).toBe('tool:json');
    expect(ids('pdf')[0]).toMatch(/tool:(pdf|topdf)/);
    expect(ids('JSON formatter')[0]).toBe('tool:json');
  });
  it('finds by description keywords', () => {
    expect(ids('regex')).toContain('tool:text');
    expect(ids('cron')).toContain('tool:time');
    expect(ids('offline')).toContain('page:offline');
    expect(ids('dark')).toContain('act:t-dark');
  });
  it('returns nothing for gibberish and caps results', () => {
    expect(ids('zzzzqqq')).toEqual([]);
    expect(ids('e').length).toBeLessThanOrEqual(MAX_RESULTS);
  });
  it('puts recent tools first when the query is empty', () => {
    const r = ids('', ['yaml', 'qr']);
    expect(r.slice(0, 2)).toEqual(['tool:yaml', 'tool:qr']);
    expect(ids('', [], ['hash'])[0]).toBe('tool:hash');
  });
  it('uses recent tools to break ties', () => {
    const a = ids('image');
    const b = ids('image', ['photo']);
    expect(b.indexOf('tool:photo')).toBeLessThanOrEqual(a.indexOf('tool:photo'));
  });
  it('shows jobs before tools, with an address that opens the tab and the tool as the hint', () => {
    const r = search(index, 'sign a pdf', { recent: [], favorites: [] });
    expect(r[0]).toMatchObject({ id: 'job:pdf-sign', kind: 'Job', label: 'Sign a PDF', hint: 'PDF tools', url: '/pdf?do=sign' });
    expect(r[1].id).toBe('tool:pdf');
  });
  it('lists pages and actions after the tools', () => {
    const kinds = search(index, 'color', { recent: [], favorites: [] }).map((i) => i.kind);
    expect(kinds).toContain('Action');
    expect(kinds.lastIndexOf('Tool')).toBeLessThan(kinds.indexOf('Action'));
    expect(ids('how to')).toEqual(['page:guide']);
  });
  it('names the shortcut for the platform', () => {
    expect(sl('MacIntel')).toBe('⌘K');
    expect(sl('Linux x86_64')).toBe('Ctrl+K');
  });

  it('starts with recent actions and tools, then favorites, "Open a file" and the pages', () => {
    const groups = (actions: string[], recent: string[], favorites: string[]) => {
      const out: Record<string, string[]> = {};
      for (const i of search(index, '', { actions, recent, favorites })) (out[i.group] ??= []).push(i.id);
      return out;
    };
    const pages = items.filter((i) => i.kind === 'Page').map((i) => i.id);
    expect(groups([], [], [])).toEqual({ Actions: ['act:open-file'], Pages: pages });
    const g = groups(['pdf-merge', 'audio-notes', 'gone', 'pdf-sign', 'photo-ocr'], ['audio', 'pdf', 'json', 'csv', 'qr', 'hash'], ['json', 'video', 'pdf']);
    // Three actions, and no second row for their tools.
    expect(g['Recently used']).toEqual(['job:pdf-merge', 'job:audio-notes', 'job:pdf-sign', 'tool:json', 'tool:csv', 'tool:qr']);
    expect(g['Favorites']).toEqual(['tool:video', 'tool:pdf']);
    expect(Object.keys(g)).toEqual(['Recently used', 'Favorites', 'Actions', 'Pages']);
  });
  it('keeps every group in one piece, and gives every row an icon', () => {
    for (const q of ['', 'pdf', 'open', 'color', 'theme', 'convert', 'o']) {
      const rows = search(index, q, { recent: ['pdf'], favorites: ['json'], actions: ['pdf-sign'] });
      const order = rows.map((r) => r.group).filter((g, i, a) => g !== a[i - 1]);
      expect(new Set(order).size, q).toBe(order.length);
      for (const r of rows) expect(r.glyph && r.color, r.id).toBeTruthy();
    }
    expect(ids('open file')).toContain('act:open-file');
    expect(ids(' Open a file')[0]).toBe('act:open-file');
    expect(ids('feedback')[0]).toBe('page:feedback');
  });
});
