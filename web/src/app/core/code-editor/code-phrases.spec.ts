import { describe, expect, it } from 'vitest';
import { DICTS } from '../i18n/test-dicts';
import { PHRASE_KEYS, codePhrases } from './code-phrases';

describe('CodeMirror phrases', () => {
  it('covers the search panel, go to line and the announcements', () => {
    for (const k of ['Find', 'Replace', 'next', 'previous', 'all', 'match case', 'regexp', 'by word', 'replace', 'replace all', 'close', 'Go to line', 'go', 'current match', 'on line', 'replaced $ matches', 'replaced match on line $', 'Selection deleted', 'Control character']) {
      expect(PHRASE_KEYS).toContain(k);
    }
  });
  it('maps each phrase through the translator, keeping CodeMirror\'s "$"', () => {
    const m = codePhrases({ t: (s) => `[${s}]` });
    expect(m['Find']).toBe('[Find]');
    expect(m['replaced $ matches']).toBe('[replaced $ matches]');
  });
  it('has every phrase in all 8 languages, with the "$" kept', () => {
    for (const l of ['pl', 'uk', 'de', 'es', 'fr', 'pt', 'it', 'tr'] as const) {
      for (const k of PHRASE_KEYS) {
        const v = DICTS[l]![k];
        expect(v, `${l}: ${k}`).toBeTruthy();
        if (k.includes('$')) expect(v, `${l}: ${k}`).toContain('$');
      }
    }
  });
});
