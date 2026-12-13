import type { Token, Tokens } from 'marked';
import { ToolError } from '../../../core/tool-runner/tool-runner';
import { Block, FontKey, Run } from '../domain/layout';

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m);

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
      case 'codespan': out.push({ text: decode((t as Tokens.Codespan).text), font: 'code' }); break;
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
  const n = Math.max(...rows.map((r) => r.length));
  const widths = Array.from({ length: n }, (_, i) => Math.min(28, Math.max(...rows.map((r) => (r[i] ?? '').length))));
  const fmt = (r: string[]) => widths.map((w, i) => (r[i] ?? '').slice(0, w).padEnd(w)).join(' | ').trimEnd();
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
      case 'code': out.push({ kind: 'code', lines: decode((t as Tokens.Code).text).split(/\r?\n/) }); break;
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
