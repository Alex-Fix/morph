import type { Token, Tokens } from 'marked';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { Block, FontKey, Run } from '../../shared/pdf/layout';

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', mdash: '—', ndash: '–', hellip: '…',
  laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', euro: '€', bull: '•', middot: '·', deg: '°', times: '×', pound: '£', yen: '¥', cent: '¢',
};
/** Decodes character references in prose in one pass, so "&amp;lt;" becomes "&lt;". Code is never decoded. */
const decode = (s: string) =>
  s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]+));/g, (m, dec, hex, name) => {
    if (name) return NAMED[name] ?? m;
    const cp = dec ? Number(dec) : parseInt(hex, 16);
    return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : m;
  });

const MAX_DEPTH = 20;

function fontFor(bold: boolean, italic: boolean): FontKey {
  return bold && italic ? 'boldItalic' : bold ? 'bold' : italic ? 'italic' : 'regular';
}

export function inline(tokens: readonly Token[] | undefined, bold = false, italic = false, depth = 0): Run[] {
  if (!tokens || depth > MAX_DEPTH) return [];
  const out: Run[] = [];
  for (const t of tokens) {
    switch (t.type) {
      case 'strong': out.push(...inline((t as Tokens.Strong).tokens, true, italic, depth + 1)); break;
      case 'em': out.push(...inline((t as Tokens.Em).tokens, bold, true, depth + 1)); break;
      case 'del': out.push(...inline((t as Tokens.Del).tokens, bold, italic, depth + 1)); break;
      case 'codespan': out.push({ text: (t as Tokens.Codespan).text, font: 'code' }); break;
      case 'br': out.push({ text: '\n', font: 'regular' }); break;
      case 'link': {
        const l = t as Tokens.Link;
        const inner = inline(l.tokens, bold, italic, depth + 1);
        out.push(...inner);
        const shown = inner.map((r) => r.text).join('');
        if (l.href && l.href !== shown && !l.href.startsWith('#')) out.push({ text: ` (${l.href})`, font: fontFor(bold, italic) });
        break;
      }
      case 'image': out.push({ text: `[image: ${(t as Tokens.Image).text || 'picture'}]`, font: 'italic' }); break;
      case 'html': break;
      default: {
        const x = t as Tokens.Text;
        if (x.tokens?.length) out.push(...inline(x.tokens, bold, italic, depth + 1));
        else if (typeof x.text === 'string') out.push({ text: decode(x.text), font: fontFor(bold, italic) });
      }
    }
  }
  return out;
}

function tableLines(t: Tokens.Table): string[] {
  const cell = (c: Tokens.TableCell) => inline(c.tokens).map((r) => r.text).join('').replace(/\s+/g, ' ');
  const rows = [t.header.map(cell), ...t.rows.map((r) => r.map(cell))];
  let n = 0;
  for (const r of rows) if (r.length > n) n = r.length;
  const cap = Math.max(6, Math.floor((78 - 3 * (n - 1)) / n)); // keeps a row within one line of the page
  const widths: number[] = Array.from({ length: n }, () => 0);
  for (const r of rows) for (let i = 0; i < n; i++) widths[i] = Math.min(cap, Math.max(widths[i], Array.from(r[i] ?? '').length));
  const fit = (s: string, w: number) => {
    const chars = Array.from(s);
    return (chars.length > w ? chars.slice(0, w - 1).join('') + '…' : s).padEnd(w);
  };
  const fmt = (r: string[]) => widths.map((w, i) => fit(r[i] ?? '', w)).join(' | ').trimEnd();
  return [fmt(rows[0]), widths.map((w) => '-'.repeat(w)).join('-+-'), ...rows.slice(1).map(fmt)];
}

export function blocksFrom(tokens: readonly Token[], depth = 0, quote = false): Block[] {
  const out: Block[] = [];
  if (depth > MAX_DEPTH) return out;
  const textBlock = (runs: Run[]): Block => (quote ? { kind: 'quote', runs } : { kind: 'paragraph', runs });
  for (const t of tokens) {
    switch (t.type) {
      case 'space': break;
      case 'heading': out.push({ kind: 'heading', level: (t as Tokens.Heading).depth, runs: inline((t as Tokens.Heading).tokens) }); break;
      case 'paragraph': case 'text': {
        const runs = inline((t as Tokens.Paragraph).tokens ?? [t]);
        if (runs.length) out.push(textBlock(runs));
        break;
      }
      case 'list': {
        const l = t as Tokens.List;
        l.items.forEach((item, i) => {
          const marker = item.task ? (item.checked ? '[x]' : '[ ]') : l.ordered ? `${(Number(l.start) || 1) + i}.` : '•';
          const kids = blocksFrom(item.tokens, depth + 1, false);
          let first = true;
          for (const k of kids) {
            if (k.kind === 'paragraph' && first) out.push({ kind: 'item', depth, marker, runs: k.runs });
            else if (k.kind === 'paragraph') out.push({ kind: 'item', depth, marker: '', runs: k.runs });
            else if (k.kind === 'item') out.push({ ...k, depth: k.depth + (k.depth === depth ? 1 : 0) });
            else out.push(k);
            first = false;
          }
          if (kids.length === 0) out.push({ kind: 'item', depth, marker, runs: [] });
        });
        break;
      }
      case 'code': out.push({ kind: 'code', lines: (t as Tokens.Code).text.split(/\r?\n/) }); break;
      case 'blockquote': out.push(...blocksFrom((t as Tokens.Blockquote).tokens, depth + 1, true)); break;
      case 'hr': out.push({ kind: 'rule' }); break;
      case 'table': out.push({ kind: 'code', lines: tableLines(t as Tokens.Table) }); break;
      case 'html': {
        const text = decode((t as Tokens.HTML).text.replace(/<[^>]*>/g, '')).trim();
        if (text) out.push(textBlock([{ text, font: 'regular' }]));
        break;
      }
      default: {
        const text = (t as Tokens.Generic)['text'];
        if (typeof text === 'string' && text.trim()) out.push(textBlock([{ text: decode(text), font: 'regular' }]));
      }
    }
  }
  return out;
}

export async function markdownBlocks(markdown: string): Promise<Block[]> {
  const { Lexer } = await import('marked');
  try {
    return blocksFrom(Lexer.lex(markdown, { gfm: true }));
  } catch (e) {
    if (e instanceof RangeError) throw new ToolError('This is nested too deeply to read.', 'too_nested');
    throw e;
  }
}
