import { describe, expect, it } from 'vitest';
import { applyBackup, BACKUP_KEYS, makeBackup, parseBackup } from './settings-backup';

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

describe('settings backup', () => {
  it('saves only known keys and never the install id or stats choice', () => {
    const s = mem({ 'morph.favorites': '["json"]', 'morph.installId': 'abc', 'morph.statsEnabled': 'true', 'other': 'x' });
    const b = makeBackup(s, new Date('2026-01-02T03:04:05Z'));
    expect(b.settings).toEqual({ 'morph.favorites': '["json"]' });
    expect(JSON.stringify(b)).not.toContain('abc');
    expect(b.savedAt).toBe('2026-01-02T03:04:05.000Z');
  });
  it('round-trips', () => {
    const from = mem({ 'morph.theme': 'dark', 'morph.lang': 'pl', 'morph.recent': '["csv"]' });
    const r = parseBackup(JSON.stringify(makeBackup(from)));
    expect(r.ok).toBe(true);
    const to = mem();
    if (r.ok) expect(applyBackup(to, r.settings)).toBe(3);
    expect(to.getItem('morph.lang')).toBe('pl');
  });
  it('keeps recent actions, as a list of names only', () => {
    const file = (v: string) => parseBackup(JSON.stringify({ app: 'morph-settings', version: 1, settings: { 'morph.recent-actions': v } }));
    expect(file('["pdf-sign"]')).toEqual({ ok: true, settings: { 'morph.recent-actions': '["pdf-sign"]' } });
    expect(file('{"a":1}').ok).toBe(false);
  });
  it('keeps that the language offer was closed, and only that', () => {
    const file = (v: string) => parseBackup(JSON.stringify({ app: 'morph-settings', version: 1, settings: { 'morph.lang-offer': v } }));
    expect(file('closed')).toEqual({ ok: true, settings: { 'morph.lang-offer': 'closed' } });
    expect(file('other').ok).toBe(false);
  });
  it('ignores unknown keys and non-text values', () => {
    const r = parseBackup(JSON.stringify({ app: 'morph-settings', version: 1, settings: { 'morph.installId': 'x', 'morph.theme': 5, 'morph.lang': 'de', __proto__: { a: 1 } } }));
    expect(r).toEqual({ ok: true, settings: { 'morph.lang': 'de' } });
  });
  it('rejects other files', () => {
    expect(parseBackup('nope').ok).toBe(false);
    expect(parseBackup('{"app":"x"}').ok).toBe(false);
    expect(parseBackup('null').ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: 'morph-settings', version: 1, settings: {} })).ok).toBe(false);
    expect(parseBackup('x'.repeat(70_000)).ok).toBe(false);
  });
  it('applies only allowed keys', () => {
    const s = mem();
    expect(applyBackup(s, { 'morph.theme': 'dark', 'morph.installId': 'x' })).toBe(1);
    expect(s.getItem('morph.installId')).toBeNull();
    expect(BACKUP_KEYS).not.toContain('morph.installId');
  });
});

describe('settings values', () => {
  const parse = (settings: Record<string, string>) => parseBackup(JSON.stringify({ app: 'morph-settings', version: 1, settings }));
  it('drops values the app would not accept', () => {
    expect(parse({ 'morph.theme': '<img src=x>', 'morph.lang': 'xx', 'morph.favorites': 'not json{' }).ok).toBe(false);
    expect(parse({ 'morph.theme': 'dark', 'morph.lang': 'xx' })).toEqual({ ok: true, settings: { 'morph.theme': 'dark' } });
    expect(parse({ 'morph.favorites': '[1,2]' }).ok).toBe(false);
    expect(parse({ 'morph.favorites': '["json"]', 'morph.guide': '{"a":1}' }).ok).toBe(true);
  });
  it('keeps chosen shortcuts and drops bad ones', () => {
    expect(parse({ 'morph.shortcuts': '{"quick-open":"Ctrl+Shift+K"}' })).toEqual({ ok: true, settings: { 'morph.shortcuts': '{"quick-open":"Ctrl+Shift+K"}' } });
    expect(parse({ 'morph.shortcuts': '{"quick-open":"Ctrl+C"}' }).ok).toBe(false);
    expect(parse({ 'morph.shortcuts': 'nope' }).ok).toBe(false);
  });
  it('carries the code editor choice, normalised, and drops anything else', () => {
    expect(BACKUP_KEYS).toContain('morph.editor');
    expect(parse({ 'morph.editor': '{"wrap":true,"plain":false}' })).toEqual({ ok: true, settings: { 'morph.editor': '{"wrap":true,"plain":false}' } });
    expect(parse({ 'morph.editor': ' { "plain" : true , "wrap" : false } ' })).toEqual({ ok: true, settings: { 'morph.editor': '{"wrap":false,"plain":true}' } });
    for (const bad of ['{"wrap":true}', '{"wrap":true,"plain":false,"code":"x"}', '{"wrap":"yes","plain":false}', '[]', 'true', 'nope', `{"wrap":true,"plain":false${' '.repeat(64)}}`]) {
      expect(parse({ 'morph.editor': bad }).ok, bad).toBe(false);
    }
  });
  it('carries the hidden extension tip, and only that exact value', () => {
    expect(makeBackup(mem({ 'morph.extension-tip': 'dismissed' })).settings).toEqual({ 'morph.extension-tip': 'dismissed' });
    expect(parse({ 'morph.extension-tip': 'dismissed' })).toEqual({ ok: true, settings: { 'morph.extension-tip': 'dismissed' } });
    for (const bad of ['', 'shown', 'Dismissed', 'dismissed ', 'true']) expect(parse({ 'morph.extension-tip': bad }).ok, bad).toBe(false);
  });
  it('requires version 1', () => {
    expect(parseBackup(JSON.stringify({ app: 'morph-settings', version: 99, settings: { 'morph.theme': 'dark' } })).ok).toBe(false);
  });
});
