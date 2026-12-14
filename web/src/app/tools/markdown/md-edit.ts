/** Toolbar actions for a Markdown textarea. Pure: text and selection in, text and selection out. */
export interface Sel { text: string; start: number; end: number }
export type Action =
  | 'bold' | 'italic' | 'strike' | 'code' | 'link'
  | 'h1' | 'h2' | 'h3' | 'quote' | 'ul' | 'ol' | 'task'
  | 'codeblock' | 'hr' | 'table';

const PLACEHOLDER: Record<string, string> = { bold: 'bold text', italic: 'italic text', strike: 'text', code: 'code', link: 'link text' };
const MARK: Record<string, string> = { bold: '**', italic: '*', strike: '~~', code: '`' };

const runBefore = (t: string, i: number, ch: string): number => { let n = 0; while (i - n - 1 >= 0 && t[i - n - 1] === ch) n++; return n; };
const runAfter = (t: string, i: number, ch: string): number => { let n = 0; while (i + n < t.length && t[i + n] === ch) n++; return n; };

/** Is the mark present on both sides? `*` also forms part of `**` and `***`: an odd run holds italic, a run of two or more holds bold. */
function marked(mark: string, before: number, after: number): boolean {
  const k = Math.min(before, after);
  if (mark === '*') return k % 2 === 1;
  if (mark === '**') return k >= 2;
  return k >= mark.length;
}

/** Wraps the selection in a mark, or takes the mark off when it is already there. */
function wrap(s: Sel, mark: string, placeholder: string): Sel {
  const { text, start, end } = s;
  const inner = text.slice(start, end);
  const ch = mark[0];
  // Selection that includes the marks (and has no other marks of the same kind in the middle: `*a* and *b*` is two spans).
  const runL = runAfter(inner, 0, ch);
  const runT = runBefore(inner, inner.length, ch);
  if (inner.length > runL + runT && marked(mark, runL, runT)) {
    const middle = inner.slice(runL, inner.length - runT);
    if (!middle.includes(ch)) {
      const un = inner.slice(mark.length, inner.length - mark.length);
      return { text: text.slice(0, start) + un + text.slice(end), start, end: start + un.length };
    }
  }
  // Marks just outside the selection.
  const nb = runBefore(text, start, ch);
  const na = runAfter(text, end, ch);
  if (marked(mark, nb, na) && !inner.includes(ch)) {
    return { text: text.slice(0, start - mark.length) + inner + text.slice(end + mark.length), start: start - mark.length, end: end - mark.length };
  }
  const body = inner || placeholder;
  // Spaces stay outside the marks, or the result would not render as emphasis.
  const lead = /^\s*/.exec(body)![0];
  const trail = body.trim() ? /\s*$/.exec(body)![0] : '';
  const core = body.slice(lead.length, body.length - trail.length);
  const out = lead + mark + core + mark + trail;
  const s0 = start + lead.length + mark.length;
  return { text: text.slice(0, start) + out + text.slice(end), start: s0, end: s0 + core.length };
}

/** Applies a change to each whole line the selection touches. */
function lines(s: Sel, change: (ls: string[]) => string[]): Sel {
  const { text } = s;
  const from = s.start === 0 ? 0 : text.lastIndexOf('\n', s.start - 1) + 1;
  let to = text.indexOf('\n', s.end);
  if (to === -1) to = text.length;
  // A selection that ends at the very start of a line does not include that line.
  if (s.end > s.start && text[s.end - 1] === '\n') to = s.end - 1;
  const out = change(text.slice(from, to).split('\n')).join('\n');
  return { text: text.slice(0, from) + out + text.slice(to), start: from, end: from + out.length };
}

/** Adds or removes a line prefix after the line's indent, so nested list items keep their place. */
const toggleLines = (s: Sel, prefix: (i: number) => string, has: RegExp): Sel =>
  lines(s, (ls) => {
    const live = ls.filter((l) => l.trim() !== '');
    if (live.length === 0) return [prefix(0) + ls[0], ...ls.slice(1)];
    const all = live.every((l) => has.test(l.trimStart()));
    let n = 0;
    return ls.map((l) => {
      if (l.trim() === '') return l;
      const indent = /^\s*/.exec(l)![0];
      const rest = l.slice(indent.length);
      return indent + (all ? rest.replace(has, '') : prefix(n++) + rest.replace(/^(?:[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)/, ''));
    });
  });

function heading(s: Sel, level: number): Sel {
  const mark = '#'.repeat(level) + ' ';
  return lines(s, (ls) => ls.map((l) => (l.startsWith(mark) ? l.slice(mark.length) : mark + l.replace(/^#{1,6}\s+/, ''))));
}

export function apply(s: Sel, action: Action): Sel {
  switch (action) {
    case 'bold': case 'italic': case 'strike': case 'code':
      return wrap(s, MARK[action], PLACEHOLDER[action]);
    case 'link': {
      const label = s.text.slice(s.start, s.end) || PLACEHOLDER['link'];
      const out = `[${label}](https://)`;
      const urlStart = s.start + label.length + 3;
      return { text: s.text.slice(0, s.start) + out + s.text.slice(s.end), start: urlStart, end: urlStart + 'https://'.length };
    }
    case 'h1': return heading(s, 1);
    case 'h2': return heading(s, 2);
    case 'h3': return heading(s, 3);
    case 'quote': return toggleLines(s, () => '> ', /^>\s?/);
    case 'ul': return toggleLines(s, () => '- ', /^[-*+]\s+(?!\[[ xX]\])/);
    case 'ol': return toggleLines(s, (i) => `${i + 1}. `, /^\d+[.)]\s+/);
    case 'task': return toggleLines(s, () => '- [ ] ', /^[-*+]\s+\[[ xX]\]\s+/);
    case 'codeblock': {
      const body = s.text.slice(s.start, s.end);
      const fence = '```';
      const needsLead = s.start > 0 && s.text[s.start - 1] !== '\n' ? '\n' : '';
      const out = `${needsLead}${fence}\n${body}\n${fence}\n`;
      const cs = s.start + needsLead.length + fence.length + 1;
      return { text: s.text.slice(0, s.start) + out + s.text.slice(s.end), start: cs, end: cs + body.length };
    }
    case 'hr': {
      const before = s.text.slice(0, s.end);
      const pad = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const out = `${pad}---\n\n`;
      const pos = s.end + out.length;
      return { text: before + out + s.text.slice(s.end), start: pos, end: pos };
    }
    case 'table': {
      const before = s.text.slice(0, s.end);
      const pad = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const table = '| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n| Cell | Cell | Cell |\n';
      const start = s.end + pad.length + 2;
      const after = s.text.slice(s.end);
      // A blank line after the table, or the next line would become one of its rows.
      const tail = after === '' || after.startsWith('\n') ? '' : '\n';
      return { text: before + pad + table + tail + after, start, end: start + 'Column 1'.length };
    }
  }
}

/** Counts for the status line. */
export function stats(text: string): { words: number; chars: number; lines: number } {
  const t = text.trim();
  return { words: t ? t.split(/\s+/).length : 0, chars: text.length, lines: text === '' ? 0 : text.split('\n').length };
}

/** A complete page for "Download .html". The body is already sanitized. */
export function htmlDocument(body: string, title = 'Document'): string {
  const esc = title.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc}</title>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
}

/** The first heading, for the HTML title and the download name. */
export function titleOf(md: string): string {
  const m = /^#{1,6}\s+(.+?)\s*#*\s*$/m.exec(md);
  return m ? m[1].replace(/[*_`[\]]/g, '').slice(0, 80) : 'Document';
}
