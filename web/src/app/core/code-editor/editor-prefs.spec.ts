import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { DEFAULT_EDITOR_PREFS, EDITOR_PREFS_KEY, parseEditorPrefs, readEditorPrefs, serializeEditorPrefs } from './editor-prefs';
import { EditorPrefs } from './editor-prefs.service';

describe('morph.editor parsing', () => {
  it('gives the defaults for anything that is not the exact shape', () => {
    const bad = [null, '', 'nope', '[]', 'true', '"x"', 'null', '{"wrap":"yes"}', '{"wrap":true,"x":1}', '{"plain":1}', `{"wrap":true${' '.repeat(60)}}`, '{"__proto__":{"wrap":true}}'];
    for (const raw of bad) {
      expect(parseEditorPrefs(raw), String(raw)).toBeNull();
      expect(readEditorPrefs(raw), String(raw)).toEqual(DEFAULT_EDITOR_PREFS);
    }
    expect(DEFAULT_EDITOR_PREFS).toEqual({ wrap: false, plain: false });
  });

  it('fills a missing key with its default, but the strict form (backup) needs both', () => {
    expect(parseEditorPrefs('{"wrap":true}')).toEqual({ wrap: true, plain: false });
    expect(parseEditorPrefs('{}')).toEqual({ wrap: false, plain: false });
    expect(parseEditorPrefs('{"wrap":true}', true)).toBeNull();
    expect(parseEditorPrefs('{"wrap":true,"plain":false}', true)).toEqual({ wrap: true, plain: false });
  });

  it('round-trips all four combinations, always with both keys and nothing else', () => {
    for (const wrap of [false, true]) {
      for (const plain of [false, true]) {
        const s = serializeEditorPrefs({ wrap, plain });
        expect(Object.keys(JSON.parse(s))).toEqual(['wrap', 'plain']);
        expect(parseEditorPrefs(s, true)).toEqual({ wrap, plain });
      }
    }
    expect(serializeEditorPrefs({ wrap: true, plain: false, code: 'x' } as never)).toBe('{"wrap":true,"plain":false}');
  });
});

describe('EditorPrefs service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(EDITOR_PREFS_KEY);
    TestBed.resetTestingModule();
  });

  it('reads once, writes nothing on load, and writes the whole object only on a change', () => {
    localStorage.setItem(EDITOR_PREFS_KEY, '{"wrap":true,"plain":false}');
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const p = TestBed.inject(EditorPrefs);
    expect(p.wrap()).toBe(true);
    expect(p.plain()).toBe(false);
    expect(set).not.toHaveBeenCalled();
    p.setPlain(true);
    expect(set).toHaveBeenCalledWith(EDITOR_PREFS_KEY, '{"wrap":true,"plain":true}');
  });

  it('gives the defaults and still toggles when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const p = TestBed.inject(EditorPrefs);
    expect(p.wrap()).toBe(false);
    p.setWrap(true);
    expect(p.wrap()).toBe(true);
  });

  it('treats a hand-written bad value as the defaults', () => {
    localStorage.setItem(EDITOR_PREFS_KEY, '{"wrap":"on"}');
    const p = TestBed.inject(EditorPrefs);
    expect(p.wrap()).toBe(false);
    expect(p.plain()).toBe(false);
  });
});
