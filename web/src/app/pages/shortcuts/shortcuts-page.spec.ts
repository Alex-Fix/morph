import { describe, expect, it } from 'vitest';
import { DICTS } from '../../core/i18n/test-dicts';
import { SHORTCUT_GROUPS, showKeys } from './shortcuts-page';

describe('shortcuts page', () => {
  it('shows Mac symbols on a Mac', () => {
    expect(showKeys('Ctrl+K', true)).toBe('⌘K');
    expect(showKeys('Ctrl+Shift+Z', true)).toBe('⇧⌘Z');
    expect(showKeys('Ctrl+K', false)).toBe('Ctrl+K');
  });
  it('is fully translated', () => {
    for (const l of ['pl', 'uk', 'de', 'ru', 'es', 'fr', 'pt', 'it', 'tr'] as const) {
      for (const g of SHORTCUT_GROUPS) {
        expect(DICTS[l]![g.title], `${l}: ${g.title}`).toBeTruthy();
        for (const r of g.rows) expect(DICTS[l]![r.what], `${l}: ${r.what}`).toBeTruthy();
      }
    }
  });
});
