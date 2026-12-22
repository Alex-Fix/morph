import { describe, expect, it } from 'vitest';
import { DICTS } from '../i18n/test-dicts';
import { EDITOR_KEYS, editorHint, isRunKey } from './code-keys';

const en = { t: (s: string) => s };

describe('editor hint', () => {
  it('says Tab indents and how to leave, with Ctrl or Cmd', () => {
    expect(editorHint(en, { mac: false, run: true, plain: false })).toBe('Tab indents. To leave the editor, press Esc, then Tab. Ctrl+Enter runs. Ctrl+F finds.');
    expect(editorHint(en, { mac: true, run: true, plain: false })).toBe('Tab indents. To leave the editor, press Esc, then Tab. Cmd+Enter runs. Cmd+F finds.');
  });
  it('leaves out "runs" when the tool has no Run shortcut', () => {
    expect(editorHint(en, { mac: false, run: false, plain: false })).not.toContain('Enter');
    expect(editorHint(en, { mac: true, run: false, plain: false })).toBe('Tab indents. To leave the editor, press Esc, then Tab. Cmd+F finds.');
  });
  it('says Tab moves focus in plain mode, and only mentions Find for a read-only editor', () => {
    expect(editorHint(en, { mac: false, run: true, plain: true })).toBe('Tab moves to the next control. Ctrl+Enter runs.');
    expect(editorHint(en, { mac: true, run: true, plain: true })).toBe('Tab moves to the next control. Cmd+Enter runs.');
    expect(editorHint(en, { mac: false, run: false, plain: true })).toBe('Tab moves to the next control.');
    expect(editorHint(en, { mac: false, run: false, plain: false, readonly: true })).toBe('Ctrl+F finds.');
  });
  it('keeps only the way out of the editor on touch screens', () => {
    const exit = 'Tab indents. To leave the editor, press Esc, then Tab.';
    expect(editorHint(en, { mac: false, run: true, plain: false, touch: true })).toBe(exit);
    expect(editorHint(en, { mac: true, run: false, plain: false, touch: true })).toBe(exit);
    expect(editorHint(en, { mac: true, run: true, plain: true, touch: true })).toBe('');
    expect(editorHint(en, { mac: false, run: true, plain: false, readonly: true, touch: true })).toBe('');
  });
  it('has every hint in all 8 languages', () => {
    const all = new Set<string>();
    for (const mac of [false, true]) for (const run of [false, true]) for (const plain of [false, true]) for (const readonly of [false, true]) for (const touch of [false, true]) all.add(editorHint(en, { mac, run, plain, readonly, touch }));
    all.delete('');
    for (const r of EDITOR_KEYS) all.add(r.what);
    for (const l of ['pl', 'uk', 'de', 'es', 'fr', 'pt', 'it', 'tr'] as const) for (const k of all) expect(DICTS[l]![k], `${l}: ${k}`).toBeTruthy();
  });
});

describe('run key', () => {
  it('is Ctrl+Enter or Cmd+Enter, without Alt or Shift', () => {
    const k = (o: Partial<KeyboardEvent>) => ({ key: 'Enter', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o });
    expect(isRunKey(k({ ctrlKey: true }))).toBe(true);
    expect(isRunKey(k({ metaKey: true }))).toBe(true);
    expect(isRunKey(k({}))).toBe(false);
    expect(isRunKey(k({ ctrlKey: true, shiftKey: true }))).toBe(false);
    expect(isRunKey(k({ key: 'a', ctrlKey: true }))).toBe(false);
  });
});
