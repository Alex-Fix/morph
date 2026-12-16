import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { SHORTCUTS_KEY } from './shortcut-keys';
import { Shortcuts } from './shortcuts.service';

const key = (o: Partial<KeyboardEvent>) => ({ key: '', code: '', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o }) as KeyboardEvent;

describe('Shortcuts', () => {
  beforeEach(() => { localStorage.clear(); TestBed.resetTestingModule(); });

  it('starts with the defaults and saves a change in this browser', () => {
    const s = TestBed.inject(Shortcuts);
    expect(s.keys('quick-open')).toEqual(['Ctrl+K']);
    expect(s.set('quick-open', 'Ctrl+Shift+K')).toBeNull();
    expect(s.keys('quick-open')).toEqual(['Ctrl+Shift+K']);
    expect(s.isChanged('quick-open')).toBe(true);
    expect(JSON.parse(localStorage.getItem(SHORTCUTS_KEY)!)).toEqual({ 'quick-open': 'Ctrl+Shift+K' });
    expect(s.matches(key({ key: 'k', code: 'KeyK', ctrlKey: true, shiftKey: true }), 'quick-open')).toBe(true);
    expect(s.matches(key({ key: 'k', code: 'KeyK', ctrlKey: true }), 'quick-open')).toBe(false);
    expect(JSON.parse(JSON.stringify(s.overrides()))).toEqual({ 'quick-open': 'Ctrl+Shift+K' });
  });

  it('refuses a clash and a reserved key and keeps the old key', () => {
    const s = TestBed.inject(Shortcuts);
    const clash = s.set('quick-open', 'Ctrl+B');
    expect(clash?.problem).toContain('{name}');
    expect(clash?.other).toBe('Bold the selected text');
    expect(s.set('quick-open', 'Ctrl+C')?.problem).toBeTruthy();
    expect(s.keys('quick-open')).toEqual(['Ctrl+K']);
    expect(localStorage.getItem(SHORTCUTS_KEY)).toBeNull();
  });

  it('chooses the default again without storing it', () => {
    const s = TestBed.inject(Shortcuts);
    s.set('md-bold', 'Ctrl+Shift+Y');
    expect(s.set('md-bold', 'Ctrl+B')).toBeNull();
    expect(s.isChanged('md-bold')).toBe(false);
    expect(localStorage.getItem(SHORTCUTS_KEY)).toBeNull();
  });

  it('resets one or all', () => {
    const s = TestBed.inject(Shortcuts);
    s.set('md-bold', 'Ctrl+Shift+Y');
    s.set('md-italic', 'F8');
    s.reset('md-bold');
    expect(s.keys('md-bold')).toEqual(['Ctrl+B']);
    expect(s.changed()).toBe(true);
    s.resetAll();
    expect(s.changed()).toBe(false);
    expect(localStorage.getItem(SHORTCUTS_KEY)).toBeNull();
  });

  it('keeps one key for redo across a reload', () => {
    const s = TestBed.inject(Shortcuts);
    expect(s.set('csv-redo', 'Ctrl+Y')).toBeNull();
    expect(s.keys('csv-redo')).toEqual(['Ctrl+Y']);
    TestBed.resetTestingModule();
    expect(TestBed.inject(Shortcuts).keys('csv-redo')).toEqual(['Ctrl+Y']);
  });

  it('reads what was saved before and ignores damaged values', () => {
    localStorage.setItem(SHORTCUTS_KEY, '{"csv-undo":"F9","md-bold":"nonsense"}');
    const s = TestBed.inject(Shortcuts);
    expect(s.keys('csv-undo')).toEqual(['F9']);
    expect(s.keys('md-bold')).toEqual(['Ctrl+B']);
  });
});
