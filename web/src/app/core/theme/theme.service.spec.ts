import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseTheme, THEME_KEY, THEMES, ThemeService } from './theme.service';

describe('theme', () => {
  beforeEach(() => { localStorage.clear(); document.documentElement.removeAttribute('data-theme'); });
  afterEach(() => { localStorage.clear(); document.documentElement.removeAttribute('data-theme'); });

  it('parses stored values and falls back to auto', () => {
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('purple')).toBe('auto');
    expect(parseTheme(null)).toBe('auto');
  });

  it('applies and remembers the choice; auto follows the device', () => {
    const service = TestBed.inject(ThemeService);
    expect(service.choice()).toBe('auto');
    service.set('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    service.set('auto');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('restores a saved choice on startup', () => {
    localStorage.setItem(THEME_KEY, 'light');
    TestBed.resetTestingModule();
    expect(TestBed.inject(ThemeService).choice()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });
});

describe('theme extras', () => {
  beforeEach(() => { localStorage.clear(); document.documentElement.removeAttribute('data-theme'); TestBed.resetTestingModule(); });
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); document.documentElement.removeAttribute('data-theme'); });

  it('persists and applies light, and restores dark', () => {
    TestBed.inject(ThemeService).set('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
    localStorage.setItem(THEME_KEY, 'dark');
    TestBed.resetTestingModule();
    expect(TestBed.inject(ThemeService).choice()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('ignores an invalid stored value', () => {
    localStorage.setItem(THEME_KEY, 'purple');
    expect(TestBed.inject(ThemeService).choice()).toBe('auto');
    expect(document.documentElement.hasAttribute('data-theme')).toBe(false);
  });

  it('still applies for the session when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    const service = TestBed.inject(ThemeService);
    expect(service.choice()).toBe('auto');
    service.set('dark');
    expect(service.choice()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});

describe('theme palettes', () => {
  beforeEach(() => { localStorage.clear(); document.documentElement.removeAttribute('data-theme'); TestBed.resetTestingModule(); });
  afterEach(() => { localStorage.clear(); document.documentElement.removeAttribute('data-theme'); document.head.querySelectorAll('meta[name=theme-color]').forEach((m) => m.remove()); });

  it('accepts every listed theme and nothing else', () => {
    for (const t of THEMES) expect(parseTheme(t.id)).toBe(t.id);
    expect(THEMES.map((t) => t.id)).toEqual(['auto', 'light', 'dark', 'midnight', 'paper', 'forest']);
    expect(parseTheme('sepia')).toBe('auto');
  });

  it('applies a new theme, saves it and paints the browser toolbar', () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = '#f5f5f7';
    document.head.appendChild(meta);
    const s = TestBed.inject(ThemeService);
    s.set('forest');
    expect(document.documentElement.getAttribute('data-theme')).toBe('forest');
    expect(localStorage.getItem(THEME_KEY)).toBe('forest');
    expect(meta.content).toBe('#0b130f');
    s.set('auto');
    expect(meta.content).toBe('#f5f5f7');
  });
});

describe('theme sync', () => {
  it('index.html allow-list and styles.scss cover every theme', async () => {
    const nodeFs = 'node:fs'; // dynamic so the browser tsconfig needs no node types
    const { readFileSync } = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync: (p: string, enc: string) => string };
    const html = readFileSync('src/index.html', 'utf8');
    const scss = readFileSync('src/styles.scss', 'utf8');
    for (const t of THEMES.filter((x) => x.id !== 'auto')) {
      expect(html, `index.html allow-list: ${t.id}`).toContain(`"${t.id}"`);
      if (t.id !== 'light') expect(scss, `styles.scss: ${t.id}`).toContain(`[data-theme='${t.id}']`);
    }
  });
});
