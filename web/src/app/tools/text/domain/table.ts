export class TableError extends Error {}

export const MAX_ROWS = 2000;
export const MAX_COLS = 50;
export type TableAlign = 'left' | 'center' | 'right';
export type TableFormat = 'markdown' | 'ascii' | 'html';

/** Picks tab, semicolon, pipe or comma, whichever splits the first lines most evenly. */
export function detectDelimiter(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '').slice(0, 5);
  let best = ',', bestScore = 0;
  // Delimiters inside quotes do not count.
  const outside = (l: string, d: string) => { let q = false, n = 0; for (const ch of l) { if (ch === '"') q = !q; else if (ch === d && !q) n++; } return n; };
  for (const d of ['\t', ';', '|', ',']) {
    const counts = lines.map((l) => outside(l, d));
    const first = counts[0] ?? 0;
    if (first > 0 && counts.every((c) => c === first) && first > bestScore) { best = d; bestScore = first; }
  }
  return best;
}

/** Parses delimited text with quotes ("a,b" and "" for a quote) into rows of cells. Short rows are padded. */
export function parseTable(text: string, delimiter = detectDelimiter(text)): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false, i = 0;
  const endRow = () => {
    row.push(cell);
    cell = '';
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
    if (rows.length > MAX_ROWS) throw new TableError(`Too many rows (limit ${MAX_ROWS}).`);
  };
  while (i < text.length) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i += 2; continue; }
      if (c === '"') { quoted = false; i++; continue; }
      cell += c; i++; continue;
    }
    if (c === '"' && cell === '') { quoted = true; i++; continue; }
    if (c === delimiter) { row.push(cell); cell = ''; i++; continue; }
    if (c === '\r' && text[i + 1] === '\n') { i++; continue; }
    if (c === '\n' || c === '\r') { endRow(); i++; continue; }
    cell += c; i++;
  }
  if (quoted) throw new TableError('A quoted cell is not closed. Add the missing " or remove it.');
  if (cell !== '' || row.length > 0) endRow();
  const width = Math.max(0, ...rows.map((r) => r.length));
  if (width > MAX_COLS) throw new TableError(`Too many columns (limit ${MAX_COLS}).`);
  return rows.map((r) => [...r, ...Array(width - r.length).fill('')]);
}

const cellText = (s: string) => s.replace(/\r\n|[\r\n\u2028\u2029]/g, ' ').trim();
/** Columns a string takes in a monospace font: wide East Asian characters and emoji count 2, combining marks 0. */
function widthOf(s: string): number {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (/\p{M}/u.test(ch) || c === 0x200d || (c >= 0xfe00 && c <= 0xfe0f)) continue;
    const wide = (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe6f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1faff) || (c >= 0x20000 && c <= 0x3fffd);
    w += wide ? 2 : 1;
  }
  return w;
}
const padTo = (s: string, w: number, align: TableAlign) => {
  const gap = Math.max(0, w - widthOf(s));
  return align === 'right' ? ' '.repeat(gap) + s : align === 'center' ? ' '.repeat(Math.floor(gap / 2)) + s + ' '.repeat(Math.ceil(gap / 2)) : s + ' '.repeat(gap);
};

export function toMarkdown(rows: string[][], header: boolean, align: TableAlign): string {
  if (rows.length === 0) return '';
  const cols = rows[0].length;
  // Backslash first, then the characters that would start HTML or end the cell.
  const esc = (s: string) => cellText(s).replace(/[\\|<>&`]/g, (ch) => (ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '&' ? '&amp;' : '\\' + ch));
  const body = rows.map((r) => r.map(esc));
  const head = header ? body[0] : Array(cols).fill('');
  const data = header ? body.slice(1) : body;
  const widths = Array.from({ length: cols }, (_, c) => Math.max(3, widthOf(head[c]), ...data.map((r) => widthOf(r[c]))));
  const line = (r: string[]) => '| ' + r.map((v, c) => padTo(v, widths[c], align)).join(' | ') + ' |';
  const rule = '| ' + widths.map((w) => (align === 'left' ? ':' + '-'.repeat(w - 1) : align === 'right' ? '-'.repeat(w - 1) + ':' : ':' + '-'.repeat(w - 2) + ':')).join(' | ') + ' |';
  return [line(head), rule, ...data.map(line)].join('\n');
}

export function toAscii(rows: string[][], header: boolean, align: TableAlign): string {
  if (rows.length === 0) return '';
  const cols = rows[0].length;
  const body = rows.map((r) => r.map(cellText));
  const widths = Array.from({ length: cols }, (_, c) => Math.max(1, ...body.map((r) => widthOf(r[c]))));
  const sep = '+' + widths.map((w) => '-'.repeat(w + 2)).join('+') + '+';
  const line = (r: string[]) => '| ' + r.map((v, c) => padTo(v, widths[c], align)).join(' | ') + ' |';
  const out = [sep];
  body.forEach((r, i) => {
    out.push(line(r));
    if (i === 0 && header) out.push(sep);
  });
  if (out[out.length - 1] !== sep) out.push(sep);
  return out.join('\n');
}

const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function toHtml(rows: string[][], header: boolean): string {
  if (rows.length === 0) return '';
  const cells = (r: string[], tag: string) => '    <tr>' + r.map((v) => `<${tag}>${escHtml(cellText(v))}</${tag}>`).join('') + '</tr>';
  const head = header ? ['  <thead>', cells(rows[0], 'th'), '  </thead>'] : [];
  const data = header ? rows.slice(1) : rows;
  return ['<table>', ...head, '  <tbody>', ...data.map((r) => cells(r, 'td')), '  </tbody>', '</table>'].join('\n');
}

export function formatTable(rows: string[][], format: TableFormat, header: boolean, align: TableAlign): string {
  return format === 'markdown' ? toMarkdown(rows, header, align) : format === 'ascii' ? toAscii(rows, header, align) : toHtml(rows, header);
}
