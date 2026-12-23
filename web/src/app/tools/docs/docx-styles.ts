/**
 * Reads what `mammoth` does not tell from a .docx: the numbers in front of list items, and the look that comes from a style.
 * Pure: it gets the text of numbering.xml and styles.xml. Both are untrusted.
 */
import { XMLParser } from 'fast-xml-parser';
import { Align } from '../../shared/pdf/layout';

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown): Node[] => (Array.isArray(v) ? v : [v]).map((x) => (x === '' ? {} : x)).filter(isNode);
const child = (n: Node | undefined, name: string): Node | undefined => {
  if (!n || !Object.hasOwn(n, name)) return undefined;
  const v = n[name];
  const first: unknown = Array.isArray(v) ? v[0] : v;
  return first === '' ? {} : isNode(first) ? first : typeof first === 'string' ? {} : undefined;
};
const attr = (n: Node | undefined, name = 'val'): string | undefined => (n && typeof n[`@${name}`] === 'string' ? (n[`@${name}`] as string) : undefined);
const val = (n: Node | undefined, name: string) => attr(child(n, name));
const int = (s: string | undefined, max: number): number | undefined => (s !== undefined && /^\d{1,9}$/.test(s) ? Math.min(Number(s), max) : undefined);
const flag = (c: Node | undefined): boolean | undefined => (c ? !/^(false|0|off|none)$/i.test(attr(c) ?? '') : undefined);
const on = (n: Node | undefined, name: string) => flag(child(n, name)) === true;

function parse(xml: string): Node {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', removeNSPrefix: true, parseTagValue: false, parseAttributeValue: false, trimValues: true });
  const root: unknown = parser.parse(xml);
  return isNode(root) ? root : {};
}

interface Level { start: number; format: string; text: string; legal: boolean; restart?: number; symbol: boolean; hidden: boolean; style?: string }
interface List { abstractId: string; levels: Map<number, Level>; starts: Map<number, number> }

/** What a style says about text. `undefined` means that it says nothing. */
export type Mark = 'bold' | 'italic' | 'underline' | 'strike' | 'caps' | 'hidden';
const MARKS: readonly (readonly [Mark, string])[] = [['bold', 'b'], ['italic', 'i'], ['underline', 'u'], ['strike', 'strike'], ['caps', 'caps'], ['hidden', 'vanish']];
export interface StyleLook { heading: number | null; align?: Align | 'left'; pageBreakBefore?: boolean; hiddenRows?: boolean; marks: Partial<Record<Mark, boolean>> }

export interface Marker { text: string; level: number }

const MAX_LISTS = 5000;
const LEVELS = 9;
/** Word allows less in a level's text, and nobody reads a longer number. */
const MAX_MARKER = 255;

function readLevel(n: Node): Level {
  const alt = child(n, 'AlternateContent'); // newer number formats come with an older one to fall back on
  const format = val(n, 'numFmt') ?? val(child(alt, 'Fallback'), 'numFmt') ?? 'decimal';
  const fonts = child(child(n, 'rPr'), 'rFonts');
  return {
    start: int(val(n, 'start'), 1e6) ?? 1, format, text: (val(n, 'lvlText') ?? '').slice(0, MAX_MARKER), hidden: on(child(n, 'rPr'), 'vanish'), legal: on(n, 'isLgl'), restart: int(val(n, 'lvlRestart'), LEVELS),
    symbol: /symbol|wingdings|webdings/i.test(attr(fonts, 'ascii') ?? attr(fonts, 'hAnsi') ?? ''), style: val(n, 'pStyle'),
  };
}

export function readAlign(jc: string | null | undefined): Align | 'left' | undefined {
  if (!jc) return undefined;
  if (jc === 'center') return 'center';
  if (jc === 'right' || jc === 'end') return 'right';
  return jc === 'left' || jc === 'start' ? 'left' : 'justify';
}

/** The styles of a document with what they inherit from the styles they are based on. */
export class DocxStyles {
  private readonly styles = new Map<string, Node>();
  private readonly looks = new Map<string, StyleLook>();
  private readonly inLists = new Map<string, { numId: string; level?: number } | null>();
  /** What holds for everything that no style says something else about. */
  readonly defaults: StyleLook;
  /** The style of paragraphs that do not name one. */
  readonly defaultParagraph: string | undefined;

  constructor(xml: string | null) {
    const root = xml ? child(parse(xml), 'styles') : undefined;
    for (const s of list(root?.['style'])) {
      const id = attr(s, 'styleId');
      if (id === undefined || this.styles.has(id)) continue;
      this.styles.set(id, s);
      if (attr(s, 'type') === 'paragraph' && /^(1|true|on)$/.test(attr(s, 'default') ?? '')) this.defaultParagraph = id;
    }
    const all = child(root, 'docDefaults');
    this.defaults = this.read([{ rPr: child(child(all, 'rPrDefault'), 'rPr') ?? {}, pPr: child(child(all, 'pPrDefault'), 'pPr') ?? {} }]);
  }

  /** A style and everything it is based on, nearest first. */
  private chain(id: string): Node[] {
    const out: Node[] = [];
    const seen = new Set<string>();
    for (let next: string | undefined = id; next !== undefined && !seen.has(next) && out.length < 20;) {
      seen.add(next);
      const s = this.styles.get(next);
      if (!s) break;
      out.push(s);
      next = val(s, 'basedOn');
    }
    return out;
  }

  look(id: string | null | undefined): StyleLook {
    if (!id) return this.defaults;
    let look = this.looks.get(id);
    if (!look) this.looks.set(id, (look = this.readLook(id)));
    return look;
  }

  private readLook(id: string): StyleLook {
    const chain = this.chain(id);
    let heading: number | null = null;
    // Files without a list of styles still use the usual names.
    for (const name of chain.length ? chain.map((s) => val(s, 'name') ?? '') : [id]) {
      const m = /^heading ?([1-9])$/i.exec(name);
      heading = m ? Number(m[1]) : /^title$/i.test(name) ? 1 : /^subtitle$/i.test(name) ? 3 : null;
      if (heading !== null) break;
    }
    const own = this.read(chain);
    return { ...own, heading, align: own.align ?? this.defaults.align, pageBreakBefore: own.pageBreakBefore ?? this.defaults.pageBreakBefore };
  }

  private read(chain: readonly Node[]): StyleLook {
    const first = (group: string, name: string) => { for (const s of chain) { const c = child(child(s, group), name); if (c) return c; } return undefined; };
    const marks: StyleLook['marks'] = {};
    for (const [mark, name] of MARKS) { const v = flag(first('rPr', name)); if (v !== undefined) marks[mark] = v; }
    return { heading: null, align: readAlign(attr(first('pPr', 'jc'))), pageBreakBefore: flag(first('pPr', 'pageBreakBefore')), hiddenRows: flag(first('trPr', 'hidden')), marks };
  }

  /**
   * How text looks in the end. What the text says about itself wins. Bold and the like in both the paragraph's and the text's
   * own style cancel each other, as in Word. Hidden is different: hidden in any of them is hidden, so nothing shows by mistake.
   */
  effective(mark: Mark, own: boolean | undefined, run: StyleLook | null, paragraph: StyleLook, table: StyleLook | null = null): boolean {
    if (own !== undefined) return own;
    const base = this.defaults.marks[mark] ?? false;
    const p = paragraph.marks[mark];
    const r = run?.marks[mark];
    if (mark === 'hidden') return base || !!p || !!r || !!table?.marks.hidden;
    if (mark === 'underline') return r ?? p ?? base;
    return base || !!p !== !!r;
  }

  /** The list a paragraph style belongs to. */
  list(id: string): { numId: string; level?: number } | null {
    let found = this.inLists.get(id);
    if (found === undefined) this.inLists.set(id, (found = this.findList(id)));
    return found;
  }

  private findList(id: string): { numId: string; level?: number } | null {
    for (const s of this.chain(id)) {
      const num = child(child(s, 'pPr'), 'numPr');
      const numId = val(num, 'numId');
      if (numId !== undefined) return { numId, level: int(val(num, 'ilvl'), LEVELS - 1) };
    }
    return null;
  }
}

/** Counts the lists of a document in reading order and gives each paragraph its number, the way Word does. */
export class DocxLists {
  private readonly lists = new Map<string, List>();
  private readonly counters = new Map<string, (number | undefined)[]>();
  private readonly restarted = new Set<string>();
  /** True once a number format was used that is shown as plain digits here. */
  approximate = false;

  constructor(xml: string | null, private readonly styles: DocxStyles) {
    const root = xml ? child(parse(xml), 'numbering') : undefined;
    const abstract = new Map<string, Node>();
    for (const a of list(root?.['abstractNum'])) { const id = attr(a, 'abstractNumId'); if (id !== undefined) abstract.set(id, a); }
    const nums = new Map<string, Node>();
    for (const n of list(root?.['num'])) { const id = attr(n, 'numId'); if (id !== undefined && /^\d{1,9}$/.test(id) && nums.size < MAX_LISTS) nums.set(id, n); }
    const read = new Map<string, Map<number, Level>>(); // many lists share one definition
    for (const [id, n] of nums) {
      let abstractId = val(n, 'abstractNumId') ?? '';
      // A list can take its levels from a list style, which points at another list.
      for (let i = 0; i < 5; i++) {
        const link = val(abstract.get(abstractId), 'numStyleLink');
        const target = link === undefined ? undefined : styles.list(link)?.numId;
        const next = target === undefined ? undefined : val(nums.get(target), 'abstractNumId');
        if (next === undefined || next === abstractId) break;
        abstractId = next;
      }
      let levels = read.get(abstractId);
      if (!levels) {
        read.set(abstractId, (levels = new Map()));
        for (const l of list(abstract.get(abstractId)?.['lvl'])) levels.set(int(attr(l, 'ilvl'), LEVELS - 1) ?? 0, readLevel(l));
      }
      const starts = new Map<number, number>();
      for (const o of list(n['lvlOverride'])) {
        const at = int(attr(o, 'ilvl'), LEVELS - 1) ?? 0;
        const own = child(o, 'lvl');
        if (own) levels = new Map(levels).set(at, readLevel(own));
        const start = int(val(o, 'startOverride'), 1e6);
        if (start !== undefined) starts.set(at, start);
      }
      this.lists.set(id, { abstractId, levels, starts });
    }
  }

  get empty(): boolean {
    return this.lists.size === 0;
  }

  /**
   * A numbering.xml for `mammoth` that says for every list and level only which one it is: the "style" of a level is "list:level".
   * `mammoth` hands that text through with each paragraph. List 0 means "no number", also when the style has one.
   */
  labelledXml(): string {
    const ids = ['0', ...[...this.lists.keys()].filter((id) => id !== '0')];
    const levels = (id: string) => Array.from({ length: LEVELS }, (_, i) => `<w:lvl w:ilvl="${i}"><w:numFmt w:val="decimal"/><w:pStyle w:val="${id}:${i}"/></w:lvl>`).join('');
    return `<?xml version="1.0" encoding="UTF-8"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${
      ids.map((id) => `<w:abstractNum w:abstractNumId="${id}">${levels(id)}</w:abstractNum>`).join('')}${
      ids.map((id) => `<w:num w:numId="${id}"><w:abstractNumId w:val="${id}"/></w:num>`).join('')}</w:numbering>`;
  }

  /** The number of the next paragraph, or null when it has none. Call it once for every paragraph, in order. `label` is what `labelledXml` put in. */
  next(label: string | null | undefined, styleId: string | null | undefined): Marker | null {
    let numId: string | undefined;
    let level = 0;
    const m = /^(\d+):(\d)$/.exec(label ?? '');
    if (m) {
      numId = m[1];
      level = Number(m[2]);
    } else if (styleId) {
      const own = this.styles.list(styleId);
      if (!own) return null;
      numId = own.numId;
      level = own.level ?? 0;
      for (const [i, l] of this.lists.get(numId)?.levels ?? []) if (l.style === styleId) level = i;
    }
    const found = numId === undefined || numId === '0' ? undefined : this.lists.get(numId);
    const def = found?.levels.get(level);
    if (!found || !def) return null;

    let counts = this.counters.get(found.abstractId);
    if (!counts) this.counters.set(found.abstractId, (counts = []));
    const override = found.starts.get(level);
    const key = `${numId}:${level}`;
    if (override !== undefined && !this.restarted.has(key)) {
      this.restarted.add(key);
      counts[level] = override;
    } else counts[level] = (counts[level] ?? def.start - 1) + 1;
    for (const [i, l] of found.levels) if (i > level && (l.restart === undefined || (l.restart !== 0 && level < l.restart))) counts[i] = undefined;

    if (def.hidden) return { text: '', level };
    if (def.format === 'bullet') return { text: bullet(def, level), level };
    if (def.format === 'none') return { text: '', level };
    const text = def.text.replace(/%([1-9])/g, (_, d: string) => {
      const at = Number(d) - 1;
      const l = found.levels.get(at);
      if (!l || at > level || l.format === 'none') return '';
      return this.format(counts![at] ?? l.start, def.legal ? 'decimal' : l.format);
    });
    return { text: text.slice(0, MAX_MARKER).trim(), level };
  }

  private format(n: number, format: string): string {
    const text = formatNumber(n, format);
    if (text !== null) return text;
    this.approximate = true;
    return String(n);
  }
}

const BULLETS = ['•', '◦', '▪'];
const SAME: Readonly<Record<string, string>> = { '●': '•', '·': '•', '∙': '•', '○': '◦', 'o': '◦', '■': '▪', '□': '▪' };
/** Word draws bullets with symbol fonts, whose characters mean nothing in another font. */
function bullet(l: Level, level: number): string {
  const text = l.text.trim();
  if (!l.symbol && /^[•◦▪–—*+>-]$/.test(text)) return text;
  return (!l.symbol && Object.hasOwn(SAME, text) && SAME[text]) || BULLETS[level % BULLETS.length];
}

const ROMAN: readonly [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
const LATIN = 'abcdefghijklmnopqrstuvwxyz';
/** Word leaves out ё, й, ъ and ь. */
const CYRILLIC = 'абвгдежзиклмнопрстуфхцчшщыэюя';

/** A number the way a list shows it, or null when the format is not known here. */
export function formatNumber(n: number, format: string): string | null {
  // After the last letter Word repeats: z, aa, bb.
  const letters = (abc: string) => (n >= 1 && n <= abc.length * 30 ? abc[(n - 1) % abc.length].repeat(Math.floor((n - 1) / abc.length) + 1) : String(n));
  const roman = () => {
    if (n < 1 || n > 4999) return String(n);
    let rest = n;
    let out = '';
    for (const [v, s] of ROMAN) while (rest >= v) { out += s; rest -= v; }
    return out;
  };
  switch (format) {
    case 'decimal': return String(n);
    case 'decimalZero': return String(n).padStart(2, '0');
    case 'lowerLetter': return letters(LATIN);
    case 'upperLetter': return letters(LATIN).toUpperCase();
    case 'lowerRoman': return roman();
    case 'upperRoman': return roman().toUpperCase();
    case 'russianLower': return letters(CYRILLIC);
    case 'russianUpper': return letters(CYRILLIC).toUpperCase();
    case 'none': return '';
    default: return null;
  }
}
