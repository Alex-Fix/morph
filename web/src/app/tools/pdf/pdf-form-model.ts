/** Types and pure checks for "Fill form". No pdf-lib, no Angular, no DOM: shared by the worker code and the page. */

export type FormFieldKind = 'text' | 'checkbox' | 'radio' | 'dropdown' | 'list' | 'skipped';
export type SkipReason = 'signature' | 'button' | 'unsupported';

export type FormValue = string | boolean | string[];

export interface FormFieldInfo {
  /** Position in the form's field list; the key of the values sent back. */
  id: number;
  name: string;
  kind: FormFieldKind;
  /** 1-based page of the first widget, or null when it cannot be told. */
  page: number | null;
  readOnly: boolean;
  /** Why a field is only listed (kind 'skipped'). */
  skip?: SkipReason;
  value: FormValue;
  options: string[];
  multiline: boolean;
  password: boolean;
  /** Longest text allowed, 0 for no limit. */
  maxLength: number;
  /** Option list that allows several choices. */
  multiSelect: boolean;
  /** Dropdown that also takes typed text. */
  editable: boolean;
  /** The field's tooltip (/TU) when it has one, used as a hint next to the name. */
  tooltip?: string;
}

export interface FormInfo {
  fields: FormFieldInfo[];
  /** The form also has an XFA part, which this tool cannot read. */
  xfa: boolean;
}

/** Largest PDF accepted for form filling (the file is read into memory in the worker). */
export const MAX_FORM_BYTES = 100 * 1024 * 1024;

/** Most fields listed; more is almost certainly a broken file and would make the page unusable. */
export const MAX_FORM_FIELDS = 5000;

/** Longest text a field takes when it states no limit of its own. */
export const MAX_TEXT_LENGTH = 100_000;

/** The characters above 0x7E that the standard fonts' WinAnsi encoding has (0x80 to 0x9F, without the five holes). */
const WIN_ANSI_EXTRA = new Set<number>([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017d,
  0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
]);

export function isWinAnsi(cp: number): boolean {
  return (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || WIN_ANSI_EXTRA.has(cp);
}

/**
 * The distinct characters of `text` that the PDF's standard form font cannot show (Cyrillic, Greek, CJK, emoji, tabs...).
 * New lines are fine only when `multiline`. Emoji and other pairs count as one character.
 */
export function unencodableChars(text: string, multiline: boolean): string[] {
  const bad = new Set<string>();
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (multiline && (cp === 0x0a || cp === 0x0d)) continue;
    if (!isWinAnsi(cp)) bad.add(ch);
  }
  return [...bad];
}

/** Printable form of the characters for a message: control characters get their code. */
export function describeChars(chars: string[], max = 8): string {
  const shown = chars.slice(0, max).map((c) => (c.codePointAt(0)! < 0x20 ? `U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}` : c));
  return shown.join(', ') + (chars.length > max ? ', …' : '');
}

export function isTextLike(f: FormFieldInfo): boolean {
  return f.kind === 'text' || (f.kind === 'dropdown' && f.editable);
}

/** Whether the field takes input from the user. */
export function isFillable(f: FormFieldInfo): boolean {
  return f.kind !== 'skipped' && !f.readOnly;
}

export function sameValue(a: FormValue, b: FormValue): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => x === b[i]);
  return a === b;
}

/** A problem with one value, as an English text (translated by the caller), or null when it is fine. */
export type ValueProblem = { kind: 'chars'; chars: string[] } | { kind: 'length'; max: number } | { kind: 'option' };

export function checkValue(f: FormFieldInfo, v: FormValue): ValueProblem | null {
  if (!isFillable(f)) return null;
  // An editable dropdown keeps its text as a one-item list, so the typed text is its first item.
  const text = typeof v === 'string' ? v : f.kind === 'dropdown' && f.editable && Array.isArray(v) ? (v[0] ?? '') : null;
  if (isTextLike(f) && text !== null) {
    if (f.maxLength > 0 && [...text].length > f.maxLength) return { kind: 'length', max: f.maxLength };
    if (text.length > MAX_TEXT_LENGTH) return { kind: 'length', max: MAX_TEXT_LENGTH };
    const chars = unencodableChars(text, f.multiline);
    if (chars.length) return { kind: 'chars', chars };
  }
  if (f.kind === 'radio' && typeof v === 'string' && v !== '' && !f.options.includes(v)) return { kind: 'option' };
  if (f.kind === 'dropdown' && !f.editable && Array.isArray(v) && v.some((x) => !f.options.includes(x))) return { kind: 'option' };
  if (f.kind === 'list' && Array.isArray(v) && v.some((x) => !f.options.includes(x))) return { kind: 'option' };
  return null;
}
