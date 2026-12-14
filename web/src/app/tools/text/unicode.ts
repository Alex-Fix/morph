/** Unicode inspector: what is really in a piece of text. Pure functions. */

export interface CharInfo {
  char: string;
  cp: number;
  hex: string;
  utf8: string;
  utf16: string;
  category: string;
  script: string;
  note: string | null;
  invisible: boolean;
}

export const MAX_CHARS = 2000;

const NAMES: Record<number, string> = {
  0x09: 'Tab', 0x0a: 'Line feed', 0x0d: 'Carriage return', 0x20: 'Space', 0x7f: 'Delete',
  0xa0: 'No-break space', 0xad: 'Soft hyphen', 0x1680: 'Ogham space mark', 0x180e: 'Mongolian vowel separator',
  0x200b: 'Zero width space', 0x200c: 'Zero width non-joiner', 0x200d: 'Zero width joiner', 0x200e: 'Left-to-right mark', 0x200f: 'Right-to-left mark',
  0x2028: 'Line separator', 0x2029: 'Paragraph separator', 0x202a: 'Left-to-right embedding', 0x202b: 'Right-to-left embedding', 0x202c: 'Pop directional formatting',
  0x202d: 'Left-to-right override', 0x202e: 'Right-to-left override', 0x202f: 'Narrow no-break space', 0x205f: 'Medium mathematical space', 0x2060: 'Word joiner',
  0x2066: 'Left-to-right isolate', 0x2067: 'Right-to-left isolate', 0x2068: 'First strong isolate', 0x2069: 'Pop directional isolate',
  0x3000: 'Ideographic space', 0xfeff: 'Zero width no-break space (byte order mark)', 0xfffd: 'Replacement character', 0x2018: 'Left single quotation mark',
  0x2019: 'Right single quotation mark', 0x201c: 'Left double quotation mark', 0x201d: 'Right double quotation mark', 0x2013: 'En dash', 0x2014: 'Em dash',
  0x2026: 'Horizontal ellipsis', 0x00b7: 'Middle dot', 0x2022: 'Bullet', 0x00d7: 'Multiplication sign', 0x2212: 'Minus sign', 0x2011: 'Non-breaking hyphen',
};

const CATEGORIES: [string, string][] = [
  ['Lu', 'Uppercase letter'], ['Ll', 'Lowercase letter'], ['Lt', 'Titlecase letter'], ['Lm', 'Modifier letter'], ['Lo', 'Other letter'],
  ['Mn', 'Combining mark'], ['Mc', 'Spacing mark'], ['Me', 'Enclosing mark'], ['Nd', 'Digit'], ['Nl', 'Letter number'], ['No', 'Other number'],
  ['Pc', 'Connector punctuation'], ['Pd', 'Dash'], ['Ps', 'Opening bracket'], ['Pe', 'Closing bracket'], ['Pi', 'Opening quote'], ['Pf', 'Closing quote'], ['Po', 'Punctuation'],
  ['Sm', 'Math symbol'], ['Sc', 'Currency symbol'], ['Sk', 'Modifier symbol'], ['So', 'Other symbol'],
  ['Zs', 'Space'], ['Zl', 'Line separator'], ['Zp', 'Paragraph separator'], ['Cc', 'Control character'], ['Cf', 'Format character (invisible)'], ['Co', 'Private use'], ['Cn', 'Unassigned'],
];
const CAT_RE = CATEGORIES.map(([c, n]) => [new RegExp(`^\\p{${c}}$`, 'u'), c, n] as const);
const SCRIPTS = ['Latin', 'Cyrillic', 'Greek', 'Arabic', 'Hebrew', 'Han', 'Hiragana', 'Katakana', 'Hangul', 'Thai', 'Devanagari', 'Armenian', 'Georgian'];
const SCRIPT_RE = SCRIPTS.map((s) => [new RegExp(`^\\p{Script=${s}}$`, 'u'), s] as const);

export function utf8Bytes(cp: number): number[] {
  if (cp < 0x80) return [cp];
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 63)];
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
  return [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
}

const h = (n: number, w = 2) => n.toString(16).toUpperCase().padStart(w, '0');

const HIDDEN = /^(?:[\p{Cf}\p{Zl}\p{Zp}\p{Cc}]|\p{Zs})$/u;
const KEEP = new Set([0x20, 0x09, 0x0a, 0x0d]);
/** Characters people use to hide things: invisible formatting, odd spaces, controls, fillers, stray variation selectors. */
const TRICKS = new Set([0x034f, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x2800, 0x3164, 0xffa0]);
const isVariation = (cp: number) => (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
const isJoiner = (cp: number) => cp === 0x200c || cp === 0x200d;

/** One flag per code point. A joiner between two visible characters (emoji sequences, Persian and Indic text) is not flagged. */
export function hiddenMask(text: string): boolean[] {
  const cps = [...text];
  return cps.map((ch, i) => {
    const cp = ch.codePointAt(0)!;
    if (KEEP.has(cp)) return false;
    const prev = cps[i - 1], next = cps[i + 1];
    const ws = (x?: string) => x === undefined || /^\s$/u.test(x) || HIDDEN.test(x);
    if (isJoiner(cp)) return ws(prev) || ws(next);
    if (isVariation(cp)) return !prev || /^[A-Za-z]$/.test(prev);
    return HIDDEN.test(ch) || TRICKS.has(cp);
  });
}

export function inspect(text: string): { chars: CharInfo[]; truncated: boolean } {
  const chars: CharInfo[] = [];
  const hidden = hiddenMask(text);
  let truncated = false;
  for (const ch of text) {
    if (chars.length >= MAX_CHARS) { truncated = true; break; }
    const cp = ch.codePointAt(0)!;
    const cat = CAT_RE.find(([re]) => re.test(ch));
    const script = SCRIPT_RE.find(([re]) => re.test(ch))?.[1] ?? (/^\p{Script=Common}$/u.test(ch) ? 'Common' : /^\p{Script=Inherited}$/u.test(ch) ? 'Inherited' : 'Other');
    const code = cat?.[1] ?? 'Cn';
    const lone = cp >= 0xd800 && cp <= 0xdfff;
    const invisible = hidden[chars.length];
    const units = cp > 0xffff ? [(cp - 0x10000 >> 10) + 0xd800, ((cp - 0x10000) & 0x3ff) + 0xdc00] : [cp];
    chars.push({
      char: ch, cp,
      hex: 'U+' + h(cp, 4),
      utf8: lone ? 'invalid' : utf8Bytes(cp).map((b) => h(b)).join(' '),
      utf16: units.map((u) => h(u, 4)).join(' '),
      category: lone ? 'Lone surrogate (broken text)' : cat?.[2] ?? 'Unassigned',
      script,
      note: NAMES[cp] ?? (cp < 0x20 ? 'Control character' : null),
      invisible,
    });
  }
  return { chars, truncated };
}

const LOOKALIKE = /[\u0430\u0435\u043e\u0440\u0441\u0443\u0445\u0456\u0458\u0455\u0501\u051b\u051d\u0410\u0412\u0415\u041a\u041c\u041d\u041e\u0420\u0421\u0422\u0425\u03bf\u03b1\u03c1\u03bd\u03c5\u03c4\u03b9\u0391\u0392\u0395\u0396\u0397\u0399\u039a\u039c\u039d\u039f\u03a1\u03a4\u03a5\u03a7]/;

/** True when one word has Latin letters together with a Cyrillic or Greek letter that looks like a Latin one. */
export function mixedScripts(text: string): boolean {
  return text.slice(0, 100_000).split(/[\s/]+/).some((w) => w.length > 1 && /\p{Script=Latin}/u.test(w) && LOOKALIKE.test(w));
}

export interface Norm { form: 'NFC' | 'NFD' | 'NFKC' | 'NFKD'; text: string; codePoints: number; same: boolean }

export function normalizations(text: string): Norm[] {
  return (['NFC', 'NFD', 'NFKC', 'NFKD'] as const).map((form) => {
    const t = text.normalize(form);
    return { form, text: t, codePoints: [...t].length, same: t === text };
  });
}

/** Text with every invisible or unusual space made visible, as <U+200B>. */
export function revealInvisible(text: string): string {
  const mask = hiddenMask(text);
  return [...text].map((ch, i) => (mask[i] ? `<U+${h(ch.codePointAt(0)!, 4)}>` : ch)).join('');
}

/** Removes hidden characters and turns odd spaces into plain ones. */
export function cleanInvisible(text: string): string {
  const mask = hiddenMask(text);
  return [...text].map((ch, i) => {
    if (!mask[i]) return ch;
    const cp = ch.codePointAt(0)!;
    if (cp === 0x2028 || cp === 0x2029) return '\n';
    return /^\p{Zs}$/u.test(ch) ? ' ' : '';
  }).join('');
}
