import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { FAVORITES_KEY, MAX_FAVORITES, MAX_RECENT, RECENT_KEY, ToolPrefs, parseIds, pushRecent, toggleId, toolIdFromUrl } from './tool-prefs';

const valid = new Set(['a', 'b', 'c']);

describe('list helpers', () => {
  it('parses stored ids defensively', () => {
    expect(parseIds('["a","x","b","a"]', valid, 5)).toEqual(['a', 'b']);
    expect(parseIds('["a","b","c"]', valid, 2)).toEqual(['a', 'b']);
    expect(parseIds('{"a":1}', valid, 5)).toEqual([]);
    expect(parseIds('[1,null,"c"]', valid, 5)).toEqual(['c']);
    expect(parseIds('not json', valid, 5)).toEqual([]);
    expect(parseIds(null, valid, 5)).toEqual([]);
    expect(parseIds('["__proto__","constructor"]', valid, 5)).toEqual([]);
  });
  it('toggles and respects the limit', () => {
    expect(toggleId(['a'], 'b', 5)).toEqual(['a', 'b']);
    expect(toggleId(['a', 'b'], 'a', 5)).toEqual(['b']);
    expect(toggleId(['a', 'b'], 'c', 2)).toEqual(['a', 'b']);
  });
  it('keeps the newest first without duplicates', () => {
    expect(pushRecent(['a', 'b', 'c'], 'c', 3)).toEqual(['c', 'a', 'b']);
    expect(pushRecent(['a', 'b', 'c'], 'd', 3)).toEqual(['d', 'a', 'b']);
  });
  it('finds the tool in a url', () => {
    expect(toolIdFromUrl('/json')).toBe('json');
    expect(toolIdFromUrl('/json?x=1#y')).toBe('json');
    expect(toolIdFromUrl('/')).toBe('');
    expect(toolIdFromUrl('')).toBe('');
  });
});

describe('ToolPrefs', () => {
  beforeEach(() => { localStorage.clear(); TestBed.resetTestingModule(); });

  it('remembers favorites and recent tools across restarts', () => {
    const p = TestBed.inject(ToolPrefs);
    p.toggleFavorite('json');
    p.toggleFavorite('csv');
    p.visit('json');
    p.visit('csv');
    p.visit('json');
    expect(p.favorites()).toEqual(['json', 'csv']);
    expect(p.recent()).toEqual(['json', 'csv']);
    expect(p.isFavorite('csv')).toBe(true);
    TestBed.resetTestingModule();
    const q = TestBed.inject(ToolPrefs);
    expect(q.favorites()).toEqual(['json', 'csv']);
    expect(q.recent()).toEqual(['json', 'csv']);
    q.toggleFavorite('json');
    expect(JSON.parse(localStorage.getItem(FAVORITES_KEY)!)).toEqual(['csv']);
    q.toggleFavorite('csv');
    expect(localStorage.getItem(FAVORITES_KEY)).toBeNull();
  });
  it('ignores unknown tools, privacy and home pages', () => {
    const p = TestBed.inject(ToolPrefs);
    p.visit('privacy');
    p.visit('');
    p.toggleFavorite('nope');
    expect(p.recent()).toEqual([]);
    expect(p.favorites()).toEqual([]);
    expect(localStorage.getItem(RECENT_KEY)).toBeNull();
  });
  it('remembers recent actions by their fixed names only, newest first, and forgets them with the recent tools', () => {
    const p = new ToolPrefs();
    for (const id of ['pdf-merge', 'pdf-sign', 'nope', 'constructor', 'pdf-merge']) p.visitAction(id);
    expect(p.recentActions()).toEqual(['pdf-merge', 'pdf-sign']);
    expect(new ToolPrefs().recentActions()).toEqual(['pdf-merge', 'pdf-sign']);
    for (const id of ['pdf-split', 'pdf-fill', 'pdf-text', 'photo-ocr', 'photo-pdf']) p.visitAction(id);
    expect(p.recentActions()).toHaveLength(6);
    p.clearRecent();
    expect([p.recentActions(), localStorage.getItem('morph.recent-actions')]).toEqual([[], null]);
    localStorage.setItem('morph.recent-actions', '["old-name", 5, "pdf-sign"]');
    expect(new ToolPrefs().recentActions()).toEqual(['pdf-sign']);
  });

  it('limits the lists and can forget recent tools', () => {
    const p = TestBed.inject(ToolPrefs);
    for (const id of ['json', 'csv', 'image', 'pdf', 'qr', 'hash', 'video', 'time']) p.visit(id);
    expect(p.recent().length).toBeLessThanOrEqual(MAX_RECENT);
    expect(p.recent()[0]).toBe('time');
    p.clearRecent();
    expect(p.recent()).toEqual([]);
    expect(MAX_FAVORITES).toBeGreaterThan(10);
  });
  it('keeps favorites and recent tools saved before the tools were renamed and regrouped (#227)', () => {
    const favorites = ['json', 'csv', 'image', 'pdf', 'svg', 'batch', 'subtitles', 'archive', 'sheet', 'sqlite', 'markdown', 'topdf', 'bgremove', 'imgedit', 'photo', 'docs', 'video', 'audio', 'crypto', 'hash', 'qr', 'utils', 'text', 'format'];
    const recent = ['photo', 'utils', 'crypto', 'archive', 'yaml', 'gen'];
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    const p = TestBed.inject(ToolPrefs);
    expect(p.favorites()).toEqual(favorites);
    expect(p.recent()).toEqual(recent);
  });
  it('survives corrupt stored data', () => {
    localStorage.setItem(FAVORITES_KEY, '{{{');
    localStorage.setItem(RECENT_KEY, '"text"');
    const p = TestBed.inject(ToolPrefs);
    expect(p.favorites()).toEqual([]);
    expect(p.recent()).toEqual([]);
  });
});
