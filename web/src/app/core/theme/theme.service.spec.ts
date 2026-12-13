import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseTheme, THEME_KEY, ThemeService } from './theme.service';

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
