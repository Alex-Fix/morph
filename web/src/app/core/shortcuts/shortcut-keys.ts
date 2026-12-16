/** Pure rules for the keys people may change. No Angular and no DOM, so they are easy to test. */

export interface ShortcutAction {
  readonly id: string;
  /** English text, translated where shown. */
  readonly label: string;
  /** What the key does when it has not been changed. The first one is the one shown. */
  readonly defaults: readonly string[];
}

/** Every shortcut that can be changed. Combos are written like "Ctrl+Shift+K"; Ctrl also means ⌘ on a Mac. */
export const ACTIONS: readonly ShortcutAction[] = [
  { id: 'quick-open', label: 'Open quick open: find any tool, page or action', defaults: ['Ctrl+K'] },
  { id: 'md-bold', label: 'Bold the selected text', defaults: ['Ctrl+B'] },
  { id: 'md-italic', label: 'Italic for the selected text', defaults: ['Ctrl+I'] },
  { id: 'csv-undo', label: 'Undo the last table edit', defaults: ['Ctrl+Z'] },
  { id: 'csv-redo', label: 'Redo the table edit', defaults: ['Ctrl+Shift+Z', 'Ctrl+Y'] },
];

export const SHORTCUTS_KEY = 'morph.shortcuts';

/** Keys the browser or the system owns (copy, paste, new tab, tab 1-9, zoom...). Taking them would break the page or be ignored. */
const RESERVED_PLAIN = new Set('ACVXFNPRSTWQLDOUHJGEM0123456789'.split(''));
const RESERVED_SHIFT = new Set('TNWQRIJCDOBMEP'.split(''));
/** Function keys that no browser uses on its own. Others (F1 help, F3 find, F5 reload, F11 full screen, ...) are taken. */
const FREE_FKEYS = new Set(['F2', 'F8', 'F9']);

const COMBO = /^(?:Ctrl\+)?(?:Shift\+)?(?:Alt\+)?(?:[A-Z0-9]|F(?:[1-9]|1[0-2]))$/;

const ASCII_KEY = /^[a-z0-9]$/i;

/** The combo of a key press ("Ctrl+Shift+K"), or null while only modifiers are held or the key is not a letter, digit or F-key.
 * The letter is the one printed on the key (so Ctrl+Z is Z on a German or French keyboard too); when the layout does not give a
 * Latin letter (Cyrillic, or Option+letter on a Mac) the key's place on the keyboard is used. */
export function comboOf(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>): string | null {
  let main: string | null = null;
  if (/^F(?:[1-9]|1[0-2])$/.test(e.code)) main = e.code;
  else if (ASCII_KEY.test(e.key)) main = e.key.toUpperCase();
  else if (/^Key[A-Z]$/.test(e.code)) main = e.code.slice(3);
  else if (/^Digit[0-9]$/.test(e.code)) main = e.code.slice(5);
  if (!main) return null;
  return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.shiftKey ? 'Shift+' : '') + (e.altKey ? 'Alt+' : '') + main;
}

export function isCombo(s: unknown): s is string {
  return typeof s === 'string' && COMBO.test(s);
}

const BAD_KEY = 'That key cannot be used. Use Ctrl with a letter or digit, or F2, F8 or F9.';
const TAKEN_KEY = 'The browser uses that key for itself. Please choose another.';
export const NOT_A_SHORTCUT = BAD_KEY;

/** Why a combo cannot be used, or null when it can. Text is English, translated where shown.
 * Alt is never allowed with a letter: AltGr (Ctrl+Alt) and Option on a Mac type characters, and Alt opens browser menus. */
export function comboProblem(combo: string): string | null {
  if (!isCombo(combo)) return BAD_KEY;
  const parts = combo.split('+');
  const main = parts[parts.length - 1];
  const ctrl = parts.includes('Ctrl');
  const shift = parts.includes('Shift');
  const alt = parts.includes('Alt');
  if (/^F\d/.test(main)) {
    if (ctrl || alt) return BAD_KEY;
    return FREE_FKEYS.has(main) ? null : TAKEN_KEY;
  }
  if (!ctrl || alt) return 'Use Ctrl (⌘ on a Mac) with a letter or digit, or F2, F8 or F9.';
  if (!shift && RESERVED_PLAIN.has(main)) return TAKEN_KEY;
  if (shift && RESERVED_SHIFT.has(main)) return TAKEN_KEY;
  return null;
}

export type Overrides = Readonly<Record<string, string>>;

/** The keys now in use for an action: the chosen one, or the defaults. */
export function keysFor(id: string, overrides: Overrides): readonly string[] {
  const a = ACTIONS.find((x) => x.id === id);
  if (!a) return [];
  return overrides[id] ? [overrides[id]] : a.defaults;
}

/** The action that already uses this combo, other than `except`, or null. */
export function conflictFor(combo: string, except: string, overrides: Overrides): ShortcutAction | null {
  return ACTIONS.find((a) => a.id !== except && keysFor(a.id, overrides).includes(combo)) ?? null;
}

/** True when choosing this combo changes nothing: the action has one default key and it is that one. */
export function isOnlyDefault(a: ShortcutAction, combo: string): boolean {
  return a.defaults.length === 1 && a.defaults[0] === combo;
}

/** Reads a stored value. Anything that is not a known action with a usable combo is dropped, so a hand-edited value cannot do harm.
 * A key that another action already uses (as a default or an earlier choice) is dropped too, so one press never does two things. */
export function parseOverrides(raw: string | null): Overrides {
  if (!raw || raw.length > 4096) return {};
  let d: unknown;
  try { d = JSON.parse(raw); } catch { return {}; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return {};
  const out: Record<string, string> = {};
  for (const a of ACTIONS) {
    const v = (d as Record<string, unknown>)[a.id];
    if (typeof v !== 'string' || comboProblem(v) !== null || isOnlyDefault(a, v)) continue;
    if (conflictFor(v, a.id, out)) continue;
    out[a.id] = v;
  }
  return out;
}

/** Whether a key press is the shortcut for this action. */
export function pressMatches(e: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>, id: string, overrides: Overrides): boolean {
  const c = comboOf(e);
  return !!c && keysFor(id, overrides).includes(c);
}

/** "Ctrl+K" shown as "⌘K" on a Mac. */
export function showKeys(keys: string, mac: boolean): string {
  return mac ? keys.replace(/Ctrl\+Shift\+/g, '⇧⌘').replace(/Ctrl\+/g, '⌘').replace(/Alt\+/g, '⌥') : keys;
}
