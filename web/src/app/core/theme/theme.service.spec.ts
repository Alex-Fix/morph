import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
