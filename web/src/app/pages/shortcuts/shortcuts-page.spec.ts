import { describe, expect, it } from 'vitest';
import { DICTS } from '../../core/i18n/test-dicts';
import { ACTIONS } from '../../core/shortcuts/shortcut-keys';
import { SHORTCUT_GROUPS, showKeys } from './shortcuts-page';

describe('shortcuts page', () => {
  it('shows Mac symbols on a Mac', () => {
    expect(showKeys('Ctrl+K', true)).toBe('⌘K');
    expect(showKeys('Ctrl+Shift+Z', true)).toBe('⇧⌘Z');
    expect(showKeys('Ctrl+K', false)).toBe('Ctrl+K');
  });
  it('lists every changeable shortcut with the same text and keys', () => {
    const rows = SHORTCUT_GROUPS.flatMap((g) => g.rows).filter((r) => r.id);
    expect(rows.map((r) => r.id).sort()).toEqual(ACTIONS.map((a) => a.id).sort());
    for (const r of rows) {
      const a = ACTIONS.find((x) => x.id === r.id)!;
      expect(r.what).toBe(a.label);
      expect(r.keys).toEqual(a.defaults);
    }
  });
  it('is fully translated', () => {
    for (const l of ['pl', 'uk', 'de', 'es', 'fr', 'pt', 'it', 'tr'] as const) {
      for (const g of SHORTCUT_GROUPS) {
        expect(DICTS[l]![g.title], `${l}: ${g.title}`).toBeTruthy();
        for (const r of g.rows) expect(DICTS[l]![r.what], `${l}: ${r.what}`).toBeTruthy();
      }
    }
  });
});
