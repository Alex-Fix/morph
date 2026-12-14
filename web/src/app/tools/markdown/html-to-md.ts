/**
 * Turns HTML into Markdown (GitHub flavoured: tables, task lists, strikethrough, fenced code).
 * The HTML is parsed into an inert document, so scripts in it never run, and the result is plain text.
 */
export const MAX_HTML = 1_000_000;
export class HtmlToMdError extends Error {}

export interface MdOptions { bullet: '-' | '*' | '+' }

const SKIP = new Set(['script', 'style', 'head', 'title', 'meta', 'link', 'template', 'noscript', 'svg', 'canvas', 'iframe', 'object', 'embed', 'audio', 'video', 'source', 'track', 'button', 'select', 'textarea']);
const BLOCK_SELECTOR = 'p,div,h1,h2,h3,h4,h5,h6,ul,ol,li,table,pre,blockquote,hr,section,article';
const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'footer', 'nav', 'aside', 'figure', 'figcaption', 'details', 'summary', 'address', 'fieldset', 'center', 'dl', 'dt', 'dd']);

const escapeText = (s: string): string => s.replace(/([\\`*_[\]<>|])/g, '\\$1').replace(/&(?=#?\w+;)/g, '\\&');

function safeUrl(u: string, image = false): string {
  const v = u.trim();
  const probe = v.replace(/[\u0000-\u0020]/g, '').toLowerCase();
  if (/^(javascript|vbscript):/.test(probe) || (probe.startsWith('data:') && (!image || probe.length > 2000 || !probe.startsWith('data:image/')))) return '';
  return v.replace(/[\u0000-\u001f]/g, '').replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/"/g, '%22').replace(/</g, '%3C').replace(/>/g, '%3E');
}

/** Moves surrounding spaces outside the marks so `** a **` becomes ` **a** `. */
function mark(m: string, inner: string): string {
  if (inner.trim() === '') return inner;
  const lead = /^\s*/.exec(inner)![0];
  const trail = /\s*$/.exec(inner)![0];
  return `${lead}${m}${inner.slice(lead.length, inner.length - trail.length)}${m}${trail}`;
}

function inlineCode(text: string): string {
  const n = (text.match(/`+/g) ?? []).reduce((m, r) => Math.max(m, r.length + 1), 1);
  const ticks = '`'.repeat(n);
  const pad = text.startsWith('`') || text.endsWith('`') || (/^ .* $/.test(text) && text.trim() !== '') ? ' ' : '';
  return `${ticks}${pad}${text}${pad}${ticks}`;
}

const MAX_DEPTH = 100;

/** Neighbouring spans of the same emphasis become one: `**a****b**` is `**ab**`. */
const mergeMarks = (s: string): string => s.replace(/([^*\\])\*\*\*\*([^*])/g, '$1$2').replace(/([^~\\])~~~~([^~])/g, '$1$2');

class Converter {
  private depth = 0;
  constructor(private readonly o: MdOptions) {}

  inline(node: Node, pre = false): string {
    let out = '';
    node.childNodes.forEach((c) => { out += this.inlineNode(c, pre); });
    return mergeMarks(out);
  }

  private inlineNode(n: Node, pre: boolean): string {
    if (n.nodeType === Node.TEXT_NODE) {
      const t = n.textContent ?? '';
      return pre ? t : escapeText(t.replace(/[\s ]+/g, ' '));
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return '';
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    if (SKIP.has(tag)) return '';
    switch (tag) {
      case 'br': return '  \n';
      case 'strong': case 'b': return mark('**', this.inline(el));
      case 'em': case 'i': case 'cite': case 'dfn': return mark('*', this.inline(el));
      case 'del': case 's': case 'strike': return mark('~~', this.inline(el));
      case 'code': case 'kbd': case 'samp': case 'tt': return inlineCode(el.textContent ?? '');
      case 'a': {
        const text = this.inline(el).replace(/\s+/g, ' ').trim();
        const href = safeUrl(el.getAttribute('href') ?? '');
        if (!href) return text;
        const title = el.getAttribute('title');
        return `[${text || href}](${href}${title ? ` "${title.replace(/"/g, '\\"')}"` : ''})`;
      }
      case 'img': {
        const src = safeUrl(el.getAttribute('src') ?? '', true);
        if (!src) return '';
        return `![${(el.getAttribute('alt') ?? '').replace(/[[\]]/g, '')}](${src})`;
      }
      case 'input': return '';
      case 'sup': return `<sup>${this.inline(el)}</sup>`;
      case 'sub': return `<sub>${this.inline(el)}</sub>`;
      default: {
        if (BLOCK.has(tag) || /^h[1-6]$/.test(tag) || ['ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'hr'].includes(tag)) return this.blocks(el).replace(/\n+/g, ' ');
        return this.inline(el, pre);
      }
    }
  }

  /** Converts the children as a sequence of blocks, separated by blank lines. */
  blocks(parent: Node): string {
    if (++this.depth > MAX_DEPTH) throw new HtmlToMdError('This HTML is nested too deeply to convert.');
    try { return this.blocksInner(parent); } finally { this.depth--; }
  }

  private blocksInner(parent: Node): string {
    const out: string[] = [];
    let run = '';
    const flush = () => {
      const t = mergeMarks(run).replace(/[ \t]*\n[ \t]*/g, (m) => (/^ {2,}\n/.test(m) ? '  \n' : '\n'));
      const para = t.split('\n').map((l) => { const x = l.trim(); return x && / {2}$/.test(l) ? x + '  ' : x; }).join('\n').trim();
      if (para) out.push(escapeLineStart(para));
      run = '';
    };
    parent.childNodes.forEach((c) => {
      if (c.nodeType === Node.ELEMENT_NODE) {
        const el = c as Element;
        const tag = el.tagName.toLowerCase();
        if (SKIP.has(tag)) return;
        const b = this.block(el, tag);
        if (b !== null) { flush(); if (b) out.push(b); return; }
        // An inline wrapper around blocks (Google Docs wraps a whole page in <b>): keep the structure inside.
        if (el.querySelector(BLOCK_SELECTOR)) { flush(); const inner = this.blocks(el); if (inner) out.push(inner); return; }
      }
      run += this.inlineNode(c, false);
    });
    flush();
    return out.join('\n\n');
  }

  /** A block element as Markdown, or null when the element is inline. */
  private block(el: Element, tag: string): string | null {
    if (/^h[1-6]$/.test(tag)) {
      const t = this.inline(el).replace(/\s+/g, ' ').trim();
      return t ? `${'#'.repeat(Number(tag[1]))} ${t.replace(/(?<=\s)#+$/, (m) => '\\' + m)}` : '';
    }
    switch (tag) {
      case 'hr': return '---';
      case 'pre': return this.fence(el);
      case 'blockquote': return this.blocks(el).split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n');
      case 'ul': case 'ol': return this.list(el, 0);
      case 'table': return this.table(el);
      case 'dt': return `**${this.inline(el).trim()}**`;
      case 'dd': return this.blocks(el);
      case 'li': return `${this.o.bullet} ${this.blocks(el)}`;
      default: return BLOCK.has(tag) ? this.blocks(el) : null;
    }
  }

  private fence(pre: Element): string {
    const code = pre.querySelector('code');
    const text = (code ?? pre).textContent ?? '';
    const cls = (code?.getAttribute('class') ?? pre.getAttribute('class') ?? '');
    const lang = /(?:language|lang)-([\w+#.-]+)/.exec(cls)?.[1] ?? '';
    const f = '`'.repeat((text.match(/`{3,}/g) ?? []).reduce((m, r) => Math.max(m, r.length + 1), 3));
    return `${f}${lang}\n${text.replace(/\n$/, '')}\n${f}`;
  }

  private list(list: Element, depth: number): string {
    if (depth > MAX_DEPTH) throw new HtmlToMdError('This HTML is nested too deeply to convert.');
    const ordered = list.tagName.toLowerCase() === 'ol';
    let n = Number.parseInt(list.getAttribute('start') ?? '', 10);
    if (!Number.isFinite(n)) n = 1;
    const items: string[] = [];
    for (const li of Array.from(list.children)) {
      if (li.tagName.toLowerCase() !== 'li') continue;
      const marker = ordered ? `${n++}. ` : `${this.o.bullet} `;
      const box = li.querySelector(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]') as HTMLInputElement | null;
      const task = box ? (box.checked || box.hasAttribute('checked') ? '[x] ' : '[ ] ') : '';
      // Nested lists are converted on their own so their indent is right; the rest of the item is a block run.
      const nested: string[] = [];
      const clone = li.cloneNode(true) as Element;
      clone.querySelectorAll(':scope > ul, :scope > ol').forEach((l) => { nested.push(this.list(l, depth + 1)); l.remove(); });
      const body = this.blocks(clone).trim();
      const pad = ' '.repeat(marker.length);
      const head = (task + body).split('\n').map((l, i) => (i === 0 ? l : l ? pad + l : l)).join('\n');
      const tail = nested.map((t) => t.split('\n').map((l) => (l ? pad + l : l)).join('\n'));
      items.push(`${marker}${head}${tail.length ? '\n' + tail.join('\n') : ''}`);
    }
    return items.join('\n');
  }

  private table(table: Element): string {
    const rows = Array.from(table.querySelectorAll('tr')).filter((r) => r.closest('table') === table);
    if (rows.length === 0) return '';
    const cells = (r: Element) => Array.from(r.children).filter((c) => /^(td|th)$/i.test(c.tagName));
    const caption = table.querySelector(':scope > caption')?.textContent?.replace(/\s+/g, ' ').trim();
    const text = (c: Element) => this.inline(c).replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
    // A cell that spans columns leaves empty cells behind it, so the columns after it stay in place.
    const data = rows.map((r) => cells(r).flatMap((c) => [text(c), ...Array.from({ length: Math.min(Math.max((Number.parseInt(c.getAttribute('colspan') ?? '1', 10) || 1) - 1, 0), 50) }, () => '')]));
    const width = data.reduce((m, r) => Math.max(m, r.length), 1);
    const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? '');
    const first = cells(rows[0]);
    const align = Array.from({ length: width }, (_, i) => {
      const c = first[i] as HTMLElement | undefined;
      const a = (c?.getAttribute('align') ?? c?.style?.textAlign ?? '').toLowerCase();
      return a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---';
    });
    const line = (r: string[]) => `| ${r.join(' | ')} |`;
    const md = [line(pad(data[0])), line(align), ...data.slice(1).map((r) => line(pad(r)))].join('\n');
    return caption ? `**${escapeText(caption)}**\n\n${md}` : md;
  }
}

/** A line that starts like Markdown syntax would turn into a heading, quote or list: escape its first character. */
function escapeLineStart(p: string): string {
  return p.split('\n').map((l) => l.replace(/^(\s*)(-{3,}|={3,}|~{3,}|\*{3,}|_{3,})\s*$/, (_m, a: string, b: string) => `${a}\\${b}`)).map((l) => l.replace(/^(\s*)([#>+-]|\d+[.)])(\s|$)/, (_m, a: string, b: string, c: string) => `${a}${b.length > 1 ? b.replace(/([.)])/, '\\$1') : '\\' + b}${c}`)).join('\n');
}

export function htmlToMarkdown(html: string, options: Partial<MdOptions> = {}): string {
  if (html.length > MAX_HTML) throw new HtmlToMdError(`That is too large for this page (limit ${MAX_HTML.toLocaleString('en')} characters).`);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const c = new Converter({ bullet: options.bullet ?? '-' });
  const out = c.blocks(doc.body).replace(/\n{3,}/g, '\n\n').trim();
  return out ? out + '\n' : '';
}
