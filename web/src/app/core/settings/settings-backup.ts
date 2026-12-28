import { EDITOR_PREFS_KEY, parseEditorPrefs, serializeEditorPrefs } from '../code-editor/editor-prefs';
import { EXTENSION_TIP_DISMISSED } from '../extension/get-extension';
import { LANGS, LANG_OFFER_CLOSED } from '../i18n/i18n';
import { parseOverrides } from '../shortcuts/shortcut-keys';
import { THEMES } from '../theme/theme.service';

/** Everything Morph remembers about the person, and nothing else. Never the install id or the statistics choice. */
export const BACKUP_KEYS = ['morph.favorites', 'morph.recent', 'morph.recent-actions', 'morph.theme', 'morph.lang', 'morph.lang-offer', 'morph.guide', 'morph.tour', 'morph.tour-banner', 'morph.shortcuts', 'morph.editor', 'morph.extension-tip'] as const;

export const BACKUP_APP = 'morph-settings';
export const MAX_BACKUP_BYTES = 64 * 1024;
const MAX_VALUE = 8 * 1024;

export interface Backup { app: typeof BACKUP_APP; version: 1; savedAt: string; settings: Record<string, string> }

interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }

/** The settings file for what is stored now. */
export function makeBackup(store: Pick<Store, 'getItem'>, now = new Date()): Backup {
  const settings: Record<string, string> = {};
  for (const k of BACKUP_KEYS) {
    const v = store.getItem(k);
    if (v !== null && v.length <= MAX_VALUE) settings[k] = v;
  }
  return { app: BACKUP_APP, version: 1, savedAt: now.toISOString(), settings };
}

const isIdList = (v: string) => {
  try {
    const d: unknown = JSON.parse(v);
    return Array.isArray(d) && d.length <= 100 && d.every((x) => typeof x === 'string' && x.length <= 40);
  } catch {
    return false;
  }
};

/** A value is kept only if the part of Morph that reads it would accept it. */
function valid(key: string, v: string): boolean {
  switch (key) {
    case 'morph.theme': return THEMES.some((t) => t.id === v);
    case 'morph.lang': return LANGS.some((l) => l.id === v);
    case 'morph.lang-offer': return v === LANG_OFFER_CLOSED;
    case 'morph.favorites':
    case 'morph.recent':
    case 'morph.recent-actions': return isIdList(v);
    case 'morph.shortcuts': return Object.keys(parseOverrides(v)).length > 0;
    case 'morph.editor': return parseEditorPrefs(v, true) !== null;
    case 'morph.extension-tip': return v === EXTENSION_TIP_DISMISSED;
    case 'morph.guide': try { return typeof JSON.parse(v) === 'object'; } catch { return false; }
    default: return v.length <= 20;
  }
}

/** The form that is written back: re-serialised from the parsed value, so a file cannot smuggle in extra data. */
function normalise(key: string, v: string): string {
  if (key === 'morph.shortcuts') return JSON.stringify(parseOverrides(v));
  if (key === EDITOR_PREFS_KEY) return serializeEditorPrefs(parseEditorPrefs(v, true)!);
  return v;
}

export type ParseResult = { ok: true; settings: Record<string, string> } | { ok: false; error: string };

/** Checks a settings file. Unknown keys and non-text values are ignored, so a file cannot write anything else. */
export function parseBackup(text: string): ParseResult {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, error: 'This file is too large to be a Morph settings file.' };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This is not a Morph settings file.' };
  }
  const d = data as Partial<Backup> | null;
  if (!d || typeof d !== 'object' || d.app !== BACKUP_APP || d.version !== 1 || !d.settings || typeof d.settings !== 'object') {
    return { ok: false, error: 'This is not a Morph settings file.' };
  }
  const settings: Record<string, string> = {};
  for (const k of BACKUP_KEYS) {
    const v = (d.settings as Record<string, unknown>)[k];
    if (typeof v === 'string' && v.length <= MAX_VALUE && valid(k, v)) settings[k] = normalise(k, v);
  }
  return Object.keys(settings).length ? { ok: true, settings } : { ok: false, error: 'The file has no settings Morph can use.' };
}

/** Writes the checked settings. Returns how many were applied. */
export function applyBackup(store: Pick<Store, 'setItem'>, settings: Record<string, string>): number {
  let n = 0;
  for (const k of BACKUP_KEYS) {
    if (k in settings) { store.setItem(k, settings[k]); n++; }
  }
  return n;
}
