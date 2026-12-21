import { ERR, SheetError } from './sheet-model';

/** Attributes by local name (`r:id` is `id`, `table:name` is `name`). */
export type Attrs = Readonly<Record<string, string>>;

export interface XmlHandler {
  /** `name` is the local name (no prefix). */
  open(name: string, attrs: Attrs, selfClosing: boolean): void;
  close(name: string): void;
  /** Character data, entities already decoded. Whitespace-only runs are delivered too. */
  text(s: string): void;
}

/** A handler may throw this to end the scan early (the rest of the document is then not read, or checked). */
export const XML_STOP = Symbol('xml-stop');

const bad = () => new SheetError(ERR.xml, 'bad_xml');

/**
 * Decodes the bytes of an XML part: UTF-16 when the byte order mark (or a "<" in UTF-16) says so, else UTF-8 (a BOM is dropped).
 * An XML declaration naming any other encoding (`ISO-8859-1`...) is an error: the bytes would be misread, not converted.
 */
export function decodeXml(b: Uint8Array): string {
  let s: string;
  let utf16 = true;
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) s = new TextDecoder('utf-16le').decode(b.subarray(2));
  else if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) s = new TextDecoder('utf-16be').decode(b.subarray(2));
  else if (b.length >= 4 && b[0] === 0x3c && b[1] === 0x00) s = new TextDecoder('utf-16le').decode(b);
  else if (b.length >= 4 && b[0] === 0x00 && b[1] === 0x3c) s = new TextDecoder('utf-16be').decode(b);
  else {
    utf16 = false;
    s = new TextDecoder('utf-8').decode(b);
    if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  }
  const m = /^\s*<\?xml\s[^>]*?\bencoding\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(s.slice(0, 300));
  const declared = (m?.[1] ?? m?.[2] ?? '').trim().toLowerCase();
  if (declared !== '' && declared !== 'utf-8' && declared !== 'utf8' && !(utf16 && /^utf-?16(?:le|be)?$/.test(declared))) {
    throw new SheetError(ERR.encoding, 'unsupported');
  }
  return s;
}

const PREDEFINED: Readonly<Record<string, string>> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

/** Decodes the five predefined entities and numeric references. Any other entity is an error (there is no DTD to define it). */
function decodeEntities(s: string): string {
  if (s.indexOf('&') < 0) return s;
  return s.replace(/&(?:(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|[a-zA-Z]+);)?/g, (_m, e: string | undefined) => {
    if (e === undefined) throw bad(); // a bare "&"
    if (e[0] === '#') {
      const cp = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) throw bad();
      return String.fromCodePoint(cp);
    }
    const v = PREDEFINED[e];
    if (v === undefined) throw bad();
    return v;
  });
}

const isSpace = (c: number) => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;
const isNameEnd = (c: number) => isSpace(c) || c === 0x3e /* > */ || c === 0x2f /* / */ || c === 0x3d /* = */;
const local = (n: string) => n.slice(n.lastIndexOf(':') + 1);

/**
 * A small non-validating XML scanner for untrusted spreadsheet parts. It never resolves anything: a document with a DOCTYPE or
 * ENTITY declaration is refused outright (no entity expansion, no external subset), so "billion laughs" and XXE have nothing to
 * work with. Works in a worker (no DOMParser), streams events and keeps no tree, so memory stays flat; nesting is capped.
 * Throws a SheetError for anything that is not well-formed (wrong nesting, bad entity, cut-off input).
 */
export function scanXml(src: string, h: XmlHandler, maxDepth = 64): void {
  if (/<!(?:doctype|entity)/i.test(src)) throw bad();
  try {
    scan(src, h, maxDepth);
  } catch (e) {
    if (e !== XML_STOP) throw e;
  }
}

function scan(src: string, h: XmlHandler, maxDepth: number): void {
  const stack: string[] = [];
  let roots = 0;
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt < 0) {
      // Trailing text after the root element must be whitespace.
      if (src.slice(i).trim() !== '') throw bad();
      break;
    }
    if (lt > i) {
      const raw = src.slice(i, lt);
      if (stack.length > 0) h.text(decodeEntities(raw));
      else if (raw.trim() !== '') throw bad();
    }
    i = lt + 1;
    const c = src.charCodeAt(i);
    if (c === 0x3f /* ? */) {
      const e = src.indexOf('?>', i);
      if (e < 0) throw bad();
      i = e + 2;
    } else if (c === 0x21 /* ! */) {
      if (src.startsWith('!--', i)) {
        const e = src.indexOf('-->', i + 3);
        if (e < 0) throw bad();
        i = e + 3;
      } else if (src.startsWith('![CDATA[', i)) {
        const e = src.indexOf(']]>', i + 8);
        if (e < 0 || stack.length === 0) throw bad();
        h.text(src.slice(i + 8, e));
        i = e + 3;
      } else throw bad();
    } else if (c === 0x2f /* / */) {
      const e = src.indexOf('>', i);
      if (e < 0) throw bad();
      const name = src.slice(i + 1, e).trim();
      const top = stack.pop();
      if (top === undefined || top !== name) throw bad();
      h.close(local(name));
      i = e + 1;
    } else {
      // Start tag.
      let p = i;
      while (p < n && !isNameEnd(src.charCodeAt(p))) p++;
      const name = src.slice(i, p);
      if (name === '') throw bad();
      const attrs: Record<string, string> = Object.create(null);
      let self = false;
      for (;;) {
        while (p < n && isSpace(src.charCodeAt(p))) p++;
        if (p >= n) throw bad();
        const ch = src.charCodeAt(p);
        if (ch === 0x3e) { p++; break; }
        if (ch === 0x2f) {
          if (src.charCodeAt(p + 1) !== 0x3e) throw bad();
          self = true;
          p += 2;
          break;
        }
        const a0 = p;
        while (p < n && !isNameEnd(src.charCodeAt(p))) p++;
        const an = src.slice(a0, p);
        while (p < n && isSpace(src.charCodeAt(p))) p++;
        if (an === '' || src.charCodeAt(p) !== 0x3d) throw bad();
        p++;
        while (p < n && isSpace(src.charCodeAt(p))) p++;
        const q = src.charCodeAt(p);
        if (q !== 0x22 && q !== 0x27) throw bad();
        const qe = src.indexOf(q === 0x22 ? '"' : "'", p + 1);
        if (qe < 0) throw bad();
        const val = src.slice(p + 1, qe);
        if (val.indexOf('<') >= 0) throw bad();
        // Namespace declarations are not data. The first attribute with a local name wins; the qualified name is kept too, so a
        // reader can ask for `office:value-type` and not get `calcext:value-type` when that one came first.
        if (an !== 'xmlns' && !an.startsWith('xmlns:')) {
          const v = decodeEntities(val);
          const ln = local(an);
          if (!(ln in attrs)) attrs[ln] = v;
          else if (ln !== an) attrs[an] = v; // a later duplicate stays reachable by its qualified name
        }
        p = qe + 1;
      }
      if (stack.length === 0) { if (++roots > 1) throw bad(); }
      const ln = local(name);
      if (self) {
        h.open(ln, attrs, true);
        h.close(ln);
      } else {
        if (stack.length >= maxDepth) throw bad();
        stack.push(name);
        h.open(ln, attrs, false);
      }
      i = p;
    }
  }
  if (stack.length !== 0 || roots === 0) throw bad();
}
