/** Plain-English reading of a JavaScript regular expression, a warning for patterns that can backtrack badly, and presets. */

export interface Part { depth: number; token: string; meaning: string }

const CLASS_ESC: Record<string, string> = { d: 'a digit', D: 'anything but a digit', w: 'a letter, digit or underscore', W: 'anything but a letter, digit or underscore', s: 'whitespace', S: 'anything but whitespace' };
const ESC: Record<string, string> = { n: 'a new line', r: 'a carriage return', t: 'a tab', f: 'a form feed', v: 'a vertical tab', '0': 'a null character', b: 'a word boundary', B: 'a position that is not a word boundary' };

function quant(q: string): string {
  const lazy = q.endsWith('?') && q.length > 1;
  const b = lazy ? q.slice(0, -1) : q;
  const text =
    b === '*' ? 'zero or more times' :
    b === '+' ? 'one or more times' :
    b === '?' ? 'optionally (zero or one time)' :
    (() => {
      const m = /^\{(\d+)(?:(,)(\d*))?\}$/.exec(b)!;
      if (!m[2]) return `exactly ${m[1]} times`;
      return m[3] === '' ? `${m[1]} or more times` : `${m[1]} to ${m[3]} times`;
    })();
  return lazy ? `${text}, as few as possible` : text;
}

function classMeaning(body: string): string {
  const neg = body.startsWith('^');
  const items: string[] = [];
  const s = neg ? body.slice(1) : body;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length) {
      const e = s[++i];
      items.push(CLASS_ESC[e] ?? ESC[e] ?? `"${e}"`);
    } else if (s[i + 1] === '-' && i + 2 < s.length) {
      items.push(`${c} to ${s[i + 2] === '\\' ? s[i + 3] : s[i + 2]}`);
      i += s[i + 2] === '\\' ? 3 : 2;
    } else items.push(`"${c}"`);
  }
  return `${neg ? 'any character except ' : 'one of '}${items.join(', ')}`;
}

/** Splits the pattern into tokens with a short meaning each. Groups indent their contents. Never throws. */
export function explainRegex(pattern: string): Part[] {
  const out: Part[] = [];
  let depth = 0;
  let i = 0;
  const push = (token: string, meaning: string) => out.push({ depth, token, meaning });
  const quantifierAt = (): string => {
    const m = /^(?:[*+?]|\{\d+(?:,\d*)?\})\??/.exec(pattern.slice(i));
    if (!m) return '';
    i += m[0].length;
    return m[0];
  };
  while (i < pattern.length) {
    const c = pattern[i];
    const start = i;
    if (c === '\\') {
      const n = pattern[i + 1] ?? '';
      i += 2;
      let meaning: string;
      if (CLASS_ESC[n]) meaning = CLASS_ESC[n];
      else if (n === 'u' && /^[0-9a-fA-F]{4}/.test(pattern.slice(i))) { i += 4; meaning = `the character U+${pattern.slice(i - 4, i).toUpperCase()}`; }
      else if (n === 'x' && /^[0-9a-fA-F]{2}/.test(pattern.slice(i))) { i += 2; meaning = `the character with code ${pattern.slice(i - 2, i).toUpperCase()}`; }
      else if (n === 'u' && pattern[i] === '{' && /^\{[0-9a-fA-F]+\}/.test(pattern.slice(i))) { const e = pattern.indexOf('}', i); i = e + 1; meaning = `the character U+${pattern.slice(start + 3, i - 1).toUpperCase()}`; }
      else if (n === 'c' && /^[A-Za-z]/.test(pattern.slice(i))) { i++; meaning = `the control character Ctrl+${pattern[i - 1].toUpperCase()}`; }
      else if (/[1-9]/.test(n)) { const d = /^\d*/.exec(pattern.slice(i))![0]; i += d.length; meaning = `the same text as group ${n}${d}`; }
      else if (n === 'k' && pattern[i] === '<') { const e = pattern.indexOf('>', i); i = e < 0 ? pattern.length : e + 1; meaning = `the same text as the group ${pattern.slice(start + 2, i)}`; }
      else if (n === 'p' || n === 'P') { const e = pattern.indexOf('}', i); i = e < 0 ? pattern.length : e + 1; meaning = `a Unicode ${n === 'P' ? 'non-' : ''}property ${pattern.slice(start + 2, i)}`; }
      else meaning = ESC[n] ?? `a literal "${n}"`;
      const q = quantifierAt();
      push(pattern.slice(start, i), q ? `${meaning}, ${quant(q)}` : meaning);
    } else if (c === '[') {
      let j = i + 1;
      if (pattern[j] === '^') j++;
      while (j < pattern.length && pattern[j] !== ']') j += pattern[j] === '\\' ? 2 : 1;
      const body = pattern.slice(i + 1, j);
      i = Math.min(j + 1, pattern.length);
      const q = quantifierAt();
      const what = body === '' ? 'nothing (an empty set never matches)' : body === '^' ? 'any character, including a new line' : classMeaning(body);
      push(pattern.slice(start, i), `${what}${q ? `, ${quant(q)}` : ''}`);
    } else if (c === '(') {
      const m = /^\((\?<=|\?<!|\?=|\?!|\?:|\?<([A-Za-z_$][\w$]*)>)?/.exec(pattern.slice(i))!;
      i += m[0].length;
      const k = m[1] ?? '';
      const meaning =
        k === '?:' ? 'a group that is not captured' :
        k === '?=' ? 'followed by (lookahead, not part of the match):' :
        k === '?!' ? 'not followed by (negative lookahead):' :
        k === '?<=' ? 'preceded by (lookbehind, not part of the match):' :
        k === '?<!' ? 'not preceded by (negative lookbehind):' :
        m[2] ? `capture group named "${m[2]}"` : 'capture group';
      push(m[0], meaning);
      depth++;
    } else if (c === ')') {
      depth = Math.max(0, depth - 1);
      i++;
      const q = quantifierAt();
      push(pattern.slice(start, i), q ? `end of group, repeated ${quant(q)}` : 'end of group');
    } else if (c === '|') { i++; push('|', 'or'); }
    else if (c === '^') { i++; push('^', 'start of the text (or of a line with the m flag)'); }
    else if (c === '$') { i++; push('$', 'end of the text (or of a line with the m flag)'); }
    else if (c === '.') { i++; const q = quantifierAt(); push(pattern.slice(start, i), `any character except a new line${q ? `, ${quant(q)}` : ''}`); }
    else {
      i++;
      const q = quantifierAt();
      // Plain letters are grouped into one literal token.
      let lit = c;
      if (!q) while (i < pattern.length && !'\\[(|)^$.*+?{'.includes(pattern[i])) { lit += pattern[i++]; if (/^(?:[*+?]|\{\d)/.test(pattern.slice(i))) { i--; lit = lit.slice(0, -1); break; } }
      push(q ? pattern.slice(start, i) : lit, q ? `"${c}", ${quant(q)}` : `the text "${lit}"`);
    }
  }
  return out;
}

const UNBOUNDED = /(?:[*+]|\{\d+,\})/;

/** A warning when the pattern has a repeated group that itself repeats: the classic cause of catastrophic backtracking. */
export function redosRisk(pattern: string): string | null {
  const stack: { start: number; inner: boolean; alt: boolean; look: boolean; branches: string[]; cur: string }[] = [];
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '\\') { for (const f of stack) f.cur += pattern.slice(i, i + 2); i++; continue; }
    if (c === '[') { let j = i + 1; while (j < pattern.length && pattern[j] !== ']') j += pattern[j] === '\\' ? 2 : 1; for (const f of stack) f.cur += pattern.slice(i, j + 1); i = j; continue; }
    if (c === '(') {
      const pre = /^\((\?<=|\?<!|\?=|\?!|\?:|\?<[A-Za-z_$][\w$]*>)?/.exec(pattern.slice(i))![0];
      stack.push({ start: i, inner: false, alt: false, look: /^\(\?<?[=!]/.test(pre), branches: [], cur: '' });
      i += pre.length - 1;
      continue;
    }
    if (c === '|' && stack.length) { const f = stack[stack.length - 1]; f.alt = true; f.branches.push(f.cur); f.cur = ''; continue; }
    if (c === ')' && stack.length) {
      const f = stack.pop()!;
      f.branches.push(f.cur);
      const after = pattern.slice(i + 1);
      const rep = UNBOUNDED.test(after.slice(0, 1)) || /^\{\d+,\d*\}/.test(after) || /^\{([2-9]|\d\d+)\}/.test(after);
      if (rep && !f.look) {
        // Every round starting with a required punctuation or letter (like \.[\w-]+) cannot be split in two ways.
        const lit = '\\\\[^dDwWsSbBnrtfv0-9kpPxu]';
        const delimited = f.branches.every((b) => new RegExp(`^(?:${lit}|[^\\\\[(.*+?{|)$^])(?![*+?{])`).test(b) || new RegExp(`(?:${lit}|[^\\\\\\[\\](){}*+?|$^.])$`).test(b));
        if (f.inner && !delimited) return 'A repeated group contains its own repetition (such as (a+)+). On some texts this makes the engine try an enormous number of paths and freeze. Make the inner part stricter or use a single repetition.';
        const first = f.branches.map((b) => /^(?:\\.|\[[^\]]*\]|.)/.exec(b)?.[0] ?? '');
        const classy = (x: string) => /^(?:\\[dDwWsS]|\.|\[)/.test(x);
        const overlap = f.alt && f.branches.some((b, x) => f.branches.some((c, y) => x < y && b !== c && (c.startsWith(b) || b.startsWith(c) || (first[x] === first[y] && first[x] !== '') || (classy(first[x]) && classy(first[y])))));
        if (overlap) return 'A repeated group has alternatives that can match the same text, such as (a|aa)+ or (\\w|\\d)+. This can make matching extremely slow on some texts.';
        if (f.alt && new Set(f.branches).size < f.branches.length) return 'A repeated group has alternatives that are the same, such as (a|a)*. This can make matching extremely slow on some texts.';
        if (f.alt && f.branches.some((b) => b === '' || /^\.[*+]$/.test(b))) return 'A repeated group has an alternative that can match anything or nothing, such as (a|.*)*. This can make matching extremely slow.';
      }
      if (stack.length && (f.inner || rep)) stack[stack.length - 1].inner = true;
      for (const g of stack) g.cur += pattern.slice(f.start, i + 1);
      continue;
    }
    if (stack.length && UNBOUNDED.test(c)) stack[stack.length - 1].inner = true;
    if (stack.length && c === '{' && /^\{\d+,\d*\}/.test(pattern.slice(i))) stack[stack.length - 1].inner = true;
    for (const f of stack) f.cur += c;
  }
  return null;
}

export interface Preset { id: string; label: string; pattern: string; flags: string; sample: string }

export const PRESETS: readonly Preset[] = [
  { id: 'email', label: 'Email address', pattern: '[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+', flags: 'i', sample: 'Write to ada@example.com or sales+uk@mail.example.org today.' },
  { id: 'url', label: 'Web address (URL)', pattern: 'https?:\\/\\/[^\\s/$.?#].[^\\s]*', flags: 'i', sample: 'See https://morph.example/docs?x=1 and http://localhost:4200/.' },
  { id: 'ipv4', label: 'IPv4 address', pattern: '\\b(?:(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1?\\d?\\d)\\b', flags: '', sample: 'Hosts: 192.168.0.1, 10.0.0.255 and 999.1.1.1' },
  { id: 'date', label: 'Date (YYYY-MM-DD)', pattern: '\\b(\\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])\\b', flags: '', sample: 'Due 2026-12-14, started 2026-01-05, not 2026-13-40.' },
  { id: 'time', label: 'Time (HH:MM)', pattern: '\\b([01]?\\d|2[0-3]):([0-5]\\d)\\b', flags: '', sample: 'Meet at 9:30, lunch 12:45, close 23:59, not 25:61.' },
  { id: 'hex', label: 'Hex color', pattern: '#(?:[0-9a-fA-F]{3}){1,2}\\b', flags: '', sample: 'Use #fff, #1e7f3e and #12345g.' },
  { id: 'phone', label: 'Phone number', pattern: '\\+?\\d[\\d\\s().-]{7,}\\d', flags: '', sample: 'Call +1 (555) 010-9999 or 020 7946 0958.' },
  { id: 'uuid', label: 'UUID', pattern: '\\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\b', flags: 'i', sample: 'id=123e4567-e89b-12d3-a456-426614174000' },
  { id: 'words', label: 'Repeated word', pattern: '\\b(\\w+)\\s+\\1\\b', flags: 'i', sample: 'This is is a test of the the system.' },
  { id: 'tag', label: 'HTML tag', pattern: '<\\/?([a-z][a-z0-9]*)\\b[^>]*>', flags: 'i', sample: '<p class="a">Hello <b>world</b></p>' },
];
