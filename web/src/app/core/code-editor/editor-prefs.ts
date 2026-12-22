/**
 * The code editor's one remembered choice: line wrapping and the plain text box. Pure parse and serialise, no Angular.
 * Stored in this browser only under `morph.editor` as `{"wrap":false,"plain":false}`. It never holds code, a language,
 * a size or a time.
 */
export interface EditorPrefsValue {
  readonly wrap: boolean;
  readonly plain: boolean;
}

export const EDITOR_PREFS_KEY = 'morph.editor';
export const DEFAULT_EDITOR_PREFS: EditorPrefsValue = { wrap: false, plain: false };

/** Longer than the longest valid value (`{"wrap":false,"plain":false}` is 28 characters) with room for spaces. */
const MAX_CHARS = 64;
const KEYS = ['wrap', 'plain'] as const;

/**
 * Reads a stored value. Returns null for anything that is not an object with only the keys `wrap` and `plain`, each a
 * boolean. A missing key takes its default, unless `strict` is set (the settings backup), where both keys must be there.
 */
export function parseEditorPrefs(raw: string | null, strict = false): EditorPrefsValue | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_CHARS) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const rec = data as Record<string, unknown>;
  const keys = Object.keys(rec);
  if (keys.some((k) => !(KEYS as readonly string[]).includes(k))) return null;
  if (strict && keys.length !== KEYS.length) return null;
  for (const k of keys) if (typeof rec[k] !== 'boolean') return null;
  return {
    wrap: typeof rec['wrap'] === 'boolean' ? rec['wrap'] : DEFAULT_EDITOR_PREFS.wrap,
    plain: typeof rec['plain'] === 'boolean' ? rec['plain'] : DEFAULT_EDITOR_PREFS.plain,
  };
}

/** Like `parseEditorPrefs`, but anything invalid gives the defaults. Never throws. */
export function readEditorPrefs(raw: string | null): EditorPrefsValue {
  return parseEditorPrefs(raw) ?? DEFAULT_EDITOR_PREFS;
}

/** The stored form: always both keys, in a fixed order, and nothing else. */
export function serializeEditorPrefs(p: EditorPrefsValue): string {
  return JSON.stringify({ wrap: p.wrap === true, plain: p.plain === true });
}
