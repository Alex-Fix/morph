/**
 * Reads what `mammoth` does not tell from a .docx: the numbers in front of list items, and the look that comes from a style.
 * Pure: it gets the text of numbering.xml and styles.xml. Both are untrusted.
 */
import { Align } from '../../shared/pdf/layout';
import { XmlElement, anyOn, attrOf, child, children, elements, nameOf, parseXml, toggle } from './docx-xml';

const val = (n: XmlElement | undefined, name: string) => attrOf(child(n, `w:${name}`), 'w:val');
const int = (s: string | undefined, max: number): number | undefined => (s !== undefined && /^\s*\d{1,9}\s*$/.test(s) ? Math.min(Number(s), max) : undefined);

interface Level { start: number; format: string; text: string; legal: boolean; restart?: number; symbol: boolean; hidden: boolean; style?: string }
interface List { abstractId: string; levels: Map<number, Level>; starts: Map<number, number> }

/** What a style says about text. `undefined` means that it says nothing. */
export type Mark = 'bold' | 'italic' | 'underline' | 'strike' | 'caps' | 'hidden';
const MARKS: readonly (readonly [Mark, string])[] = [['bold', 'w:b'], ['italic', 'w:i'], ['underline', 'w:u'], ['strike', 'w:strike'], ['caps', 'w:caps'], ['hidden', 'w:vanish']];
export interface StyleLook { heading: number | null; align?: Align | 'left'; pageBreakBefore?: boolean; hiddenRows?: boolean; marks: Partial<Record<Mark, boolean>> }

export interface Marker { text: string; level: number }

const MAX_LISTS = 5000;
const LEVELS = 9;
/** Word allows less in a level's text, and nobody reads a longer number. */
const MAX_MARKER = 255;

function readLevel(n: XmlElement): Level {
  // Newer number formats come with an older one to fall back on, which stands last.
  const formats = [...children(n, 'w:numFmt')];
  const format = attrOf(formats[formats.length - 1], 'w:val') ?? 'decimal';
  const fonts = child(child(n, 'w:rPr'), 'w:rFonts');
  return {
    start: int(val(n, 'start'), 1e6) ?? 1, format, text: (val(n, 'lvlText') ?? '').slice(0, MAX_MARKER), hidden: anyOn(children(n, 'w:rPr'), 'w:vanish') === true, legal: toggle(child(n, 'w:isLgl')) === true, restart: int(val(n, 'lvlRestart'), LEVELS),
    symbol: /symbol|wingdings|webdings/i.test(attrOf(fonts, 'w:ascii') ?? attrOf(fonts, 'w:hAnsi') ?? ''), style: val(n, 'pStyle'),
  };
}

export function readAlign(jc: string | null | undefined): Align | 'left' | undefined {
  if (!jc) return undefined;
  if (jc === 'center') return 'center';
  if (jc === 'right' || jc === 'end') return 'right';
  return jc === 'left' || jc === 'start' ? 'left' : 'justify';
}

type StyleKind = 'paragraph' | 'character' | 'table';

/** The styles of a document with what they inherit from the styles they are based on. */
export class DocxStyles {
  /** By id. Should a file have two with the same id, the first counts, but each of them can hide text. */
  private readonly styles = new Map<string, XmlElement[]>();
  private readonly looks = new Map<string, StyleLook>();
  private readonly inLists = new Map<string, { numId: string; level?: number } | null>();
  private readonly ids: string[] = [];
  private readonly numbers = new Map<string, number>();
  private readonly byDefault: Partial<Record<StyleKind, string>> = {};
  /** What holds for everything that no style says something else about. */
  readonly defaults: StyleLook;

  constructor(xml: string | null) {
    const root = xml ? parseXml(xml) : undefined;
    for (const s of root && nameOf(root) === 'w:styles' ? children(root, 'w:style') : []) {
      const id = attrOf(s, 'w:styleId');
      if (id === undefined) continue;
      const same = this.styles.get(id);
      if (same) same.push(s);
      else this.styles.set(id, [s]);
      const kind = attrOf(s, 'w:type');
      if ((kind === 'paragraph' || kind === 'character' || kind === 'table') && /^\s*(1|true|on)\s*$/.test(attrOf(s, 'w:default') ?? '')) this.byDefault[kind] = id;
    }
    const all = child(root, 'w:docDefaults');
    const text = child(all, 'w:rPrDefault');
    const paragraph = child(all, 'w:pPrDefault');
    this.defaults = this.read([text, paragraph].flatMap((s) => (s ? [[s]] : [])));
  }

  /** The style that counts for something that names `id`, or no style: an unknown one is as good as none. */
  used(kind: StyleKind, id: string | undefined): string | undefined {
    return id !== undefined && this.styles.has(id) ? id : (this.byDefault[kind] ?? (kind === 'paragraph' ? id : undefined));
  }

  /** A short stand-in for an id: a long one, written with every paragraph, would make gigabytes of a small file. */
  short(id: string): string {
    let n = this.numbers.get(id);
    if (n === undefined) this.numbers.set(id, (n = this.ids.push(id) - 1));
    return `s${n}`;
  }

  fromShort(short: string | null | undefined): string | undefined {
    const m = /^s(\d{1,9})$/.exec(short ?? '');
    return m ? this.ids[Number(m[1])] : undefined;
  }

  /** A style and everything it is based on, nearest first. */
  private chain(id: string): XmlElement[][] {
    const out: XmlElement[][] = [];
    const seen = new Set<string>();
    for (let next: string | undefined = id; next !== undefined && !seen.has(next) && out.length < 20;) {
      seen.add(next);
      const s = this.styles.get(next);
      if (!s) break;
      out.push(s);
      next = val(s[0], 'basedOn');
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
    for (const name of chain.length ? chain.map((s) => val(s[0], 'name') ?? '') : [id]) {
      const m = /^heading ?([1-9])$/i.exec(name);
      heading = m ? Number(m[1]) : /^title$/i.test(name) ? 1 : /^subtitle$/i.test(name) ? 3 : null;
      if (heading !== null) break;
    }
    const own = this.read(chain);
    return { ...own, heading, align: own.align ?? this.defaults.align, pageBreakBefore: own.pageBreakBefore ?? this.defaults.pageBreakBefore };
  }

  private read(chain: readonly (readonly XmlElement[])[]): StyleLook {
    const first = (group: string, name: string) => { for (const [s] of chain) { const c = child(child(s, group), name); if (c) return c; } return undefined; };
    const nearest = (group: string, name: string) => { for (const same of chain) { const v = anyOn(same.flatMap((s) => [...children(s, group)]), name); if (v !== undefined) return v; } return undefined; };
    const marks: StyleLook['marks'] = {};
    for (const [mark, name] of MARKS) { const v = mark === 'hidden' ? nearest('w:rPr', name) : toggle(first('w:rPr', name)); if (v !== undefined) marks[mark] = v; }
    let hiddenRows = nearest('w:trPr', 'w:hidden');
    // A table style can hide only the first row, or every second one. Which cells that is, is not worked out here: the table is left out.
    for (const s of chain.flat()) for (const part of children(s, 'w:tblStylePr')) if (anyOn(children(part, 'w:rPr'), 'w:vanish') || anyOn(children(part, 'w:trPr'), 'w:hidden')) hiddenRows = true;
    return { heading: null, align: readAlign(attrOf(first('w:pPr', 'w:jc'), 'w:val')), pageBreakBefore: toggle(first('w:pPr', 'w:pageBreakBefore')), hiddenRows, marks };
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
    for (const [s] of this.chain(id)) {
      const num = child(child(s, 'w:pPr'), 'w:numPr');
      const numId = val(num, 'numId');
      if (numId !== undefined) return { numId: numId.trim(), level: int(val(num, 'ilvl'), LEVELS - 1) };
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
    const root = xml ? parseXml(xml) : undefined;
    const abstract = new Map<string, XmlElement>();
    const nums = new Map<string, XmlElement>();
    for (const e of root && nameOf(root) === 'w:numbering' ? elements(root) : []) {
      const name = nameOf(e);
      if (name === 'w:abstractNum') { const id = attrOf(e, 'w:abstractNumId')?.trim(); if (id !== undefined) abstract.set(id, e); }
      else if (name === 'w:num') { const id = attrOf(e, 'w:numId')?.trim(); if (id !== undefined && /^\d{1,9}$/.test(id) && nums.size < MAX_LISTS) nums.set(id, e); }
    }
    const read = new Map<string, Map<number, Level>>(); // many lists share one definition
    for (const [id, n] of nums) {
      let abstractId = val(n, 'abstractNumId')?.trim() ?? '';
      // A list can take its levels from a list style, which points at another list.
      for (let i = 0; i < 5; i++) {
        const link = val(abstract.get(abstractId), 'numStyleLink');
        const target = link === undefined ? undefined : styles.list(link)?.numId;
        const next = target === undefined ? undefined : val(nums.get(target), 'abstractNumId')?.trim();
        if (next === undefined || next === abstractId) break;
        abstractId = next;
      }
      let levels = read.get(abstractId);
      if (!levels) {
        read.set(abstractId, (levels = new Map()));
        for (const l of children(abstract.get(abstractId), 'w:lvl')) levels.set(int(attrOf(l, 'w:ilvl'), LEVELS - 1) ?? 0, readLevel(l));
      }
      const starts = new Map<number, number>();
      for (const o of children(n, 'w:lvlOverride')) {
        const at = int(attrOf(o, 'w:ilvl'), LEVELS - 1) ?? 0;
        const own = child(o, 'w:lvl');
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
