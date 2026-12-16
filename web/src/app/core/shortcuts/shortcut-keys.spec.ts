import { describe, expect, it } from 'vitest';
import { ACTIONS, comboOf, comboProblem, conflictFor, keysFor, parseOverrides, pressMatches, showKeys } from './shortcut-keys';

const press = (o: Partial<KeyboardEvent>) => ({ key: '', code: '', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o });

describe('comboOf', () => {
  it('names a key press', () => {
    expect(comboOf(press({ key: 'k', code: 'KeyK', ctrlKey: true }))).toBe('Ctrl+K');
    expect(comboOf(press({ key: 'Z', code: 'KeyZ', metaKey: true, shiftKey: true }))).toBe('Ctrl+Shift+Z');
    expect(comboOf(press({ key: 'F2', code: 'F2', shiftKey: true }))).toBe('Shift+F2');
    expect(comboOf(press({ key: '5', code: 'Digit5', ctrlKey: true, altKey: true }))).toBe('Ctrl+Alt+5');
  });
  it('uses the letter printed on the key, so German, French and Dvorak keyboards work', () => {
    expect(comboOf(press({ key: 'z', code: 'KeyY', ctrlKey: true }))).toBe('Ctrl+Z'); // QWERTZ
    expect(comboOf(press({ key: 'z', code: 'KeyW', ctrlKey: true }))).toBe('Ctrl+Z'); // AZERTY
    expect(comboOf(press({ key: 'k', code: 'KeyV', ctrlKey: true }))).toBe('Ctrl+K'); // Dvorak
    expect(comboOf(press({ key: '&', code: 'Digit1', ctrlKey: true }))).toBe('Ctrl+1'); // AZERTY digit row
  });
  it('falls back to the key position when the layout gives no Latin letter', () => {
    expect(comboOf(press({ key: 'к', code: 'KeyR', ctrlKey: true }))).toBe('Ctrl+R');
    expect(comboOf(press({ key: '∆', code: 'KeyJ', altKey: true }))).toBe('Alt+J');
  });
  it('ignores modifier-only and other keys', () => {
    expect(comboOf(press({ key: 'Control', code: 'ControlLeft', ctrlKey: true }))).toBeNull();
    expect(comboOf(press({ key: 'Enter', code: 'Enter', ctrlKey: true }))).toBeNull();
    expect(comboOf(press({ key: '/', code: 'Slash', ctrlKey: true }))).toBeNull();
  });
});

describe('comboProblem', () => {
  it('accepts normal combos', () => {
    for (const c of ['Ctrl+K', 'Ctrl+Shift+K', 'F2', 'F8', 'Shift+F9', 'Ctrl+Y', 'Ctrl+B', 'Ctrl+Shift+Z']) expect(comboProblem(c), c).toBeNull();
  });
  it('rejects plain letters, junk and browser keys', () => {
    for (const c of ['K', 'Shift+K', '', 'Ctrl+', 'Ctrl+Enter', 'ctrl+k', 'Ctrl+C', 'Ctrl+V', 'Ctrl+T', 'Ctrl+W', 'Ctrl+Shift+T', 'F5', 'F12', 'F1', 'F3', 'Ctrl+F4', 'Ctrl+1', 'Ctrl+0', 'Ctrl+K+L', 'Alt+J', 'Ctrl+Alt+Q', 'Ctrl+Alt+K', 'Alt+F2', 'Alt+F4']) expect(comboProblem(c), c).toBeTruthy();
  });
});

describe('overrides', () => {
  it('uses the defaults until a key is chosen', () => {
    expect(keysFor('quick-open', {})).toEqual(['Ctrl+K']);
    expect(keysFor('csv-redo', {})).toEqual(['Ctrl+Shift+Z', 'Ctrl+Y']);
    expect(keysFor('quick-open', { 'quick-open': 'Ctrl+Shift+K' })).toEqual(['Ctrl+Shift+K']);
    expect(keysFor('nope', {})).toEqual([]);
  });
  it('finds a clash with another action, defaults included', () => {
    expect(conflictFor('Ctrl+B', 'quick-open', {})?.id).toBe('md-bold');
    expect(conflictFor('Ctrl+Y', 'quick-open', {})?.id).toBe('csv-redo');
    expect(conflictFor('Ctrl+K', 'quick-open', {})).toBeNull();
    expect(conflictFor('Ctrl+B', 'quick-open', { 'md-bold': 'Ctrl+Shift+Y' })).toBeNull();
  });
  it('matches presses against the current keys only', () => {
    const k = press({ key: 'k', code: 'KeyK', ctrlKey: true });
    expect(pressMatches(k, 'quick-open', {})).toBe(true);
    expect(pressMatches(k, 'quick-open', { 'quick-open': 'Ctrl+Shift+K' })).toBe(false);
    expect(pressMatches(press({ key: 'y', code: 'KeyY', ctrlKey: true }), 'csv-redo', {})).toBe(true);
    expect(pressMatches(press({ key: 'k', code: 'KeyK', ctrlKey: true, shiftKey: true }), 'quick-open', {})).toBe(false);
  });
  it('reads stored values safely', () => {
    expect(parseOverrides(null)).toEqual({});
    expect(parseOverrides('{bad')).toEqual({});
    expect(parseOverrides('[]')).toEqual({});
    expect(parseOverrides('"x"')).toEqual({});
    expect(parseOverrides('{"quick-open":"Ctrl+Shift+K","md-bold":"Ctrl+C","x":"Alt+L","csv-undo":5,"md-italic":"Ctrl+I"}')).toEqual({ 'quick-open': 'Ctrl+Shift+K' });
    expect(parseOverrides('{"quick-open":"Ctrl+Shift+K","md-bold":"Ctrl+Shift+K"}')).toEqual({ 'quick-open': 'Ctrl+Shift+K' });
    expect(parseOverrides('x'.repeat(5000))).toEqual({});
    // a key another action already has (its default or an earlier choice) is dropped
    expect(parseOverrides('{"csv-undo":"Ctrl+Y"}')).toEqual({});
    expect(parseOverrides('{"csv-redo":"Ctrl+Y"}')).toEqual({ 'csv-redo': 'Ctrl+Y' });
  });
  it('shows alt-with-letter as unusable because it types characters', () => {
    expect(comboProblem('Alt+J')).toBeTruthy();
  });
  it('knows every action by a unique id', () => {
    expect(new Set(ACTIONS.map((a) => a.id)).size).toBe(ACTIONS.length);
    for (const a of ACTIONS) for (const d of a.defaults) expect(comboProblem(d), d).toBeNull();
  });
});

describe('showKeys', () => {
  it('shows Mac symbols on a Mac', () => {
    expect(showKeys('Ctrl+K', true)).toBe('⌘K');
    expect(showKeys('Ctrl+Shift+Z', true)).toBe('⇧⌘Z');
    expect(showKeys('Ctrl+Shift+K', true)).toBe('⇧⌘K');
    expect(showKeys('Ctrl+K', false)).toBe('Ctrl+K');
  });
});
