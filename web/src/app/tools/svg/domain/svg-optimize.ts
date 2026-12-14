import { ToolError } from '../../../core/tool-runner/tool-runner';

export interface SvgOptions {
  /** Digits kept after the decimal point in coordinates and sizes (0 to 6). */
  precision: number;
  /** Drop comments, editor data (Inkscape, Illustrator, Sketch), metadata and the XML header. */
  removeMetadata: boolean;
  /** Drop <title> and <desc>. They help screen readers, so this is off by default. */
  removeTitles: boolean;
  /** Drop scripts, foreignObject, on* handlers and javascript: links. */
  removeScripts: boolean;
  /** Drop id attributes nothing refers to. */
  removeUnusedIds: boolean;
}

export const DEFAULT_SVG_OPTIONS: SvgOptions = { precision: 3, removeMetadata: true, removeTitles: false, removeScripts: true, removeUnusedIds: true };

export interface SvgResult {
  text: string;
  inputBytes: number;
  outputBytes: number;
}

export const MAX_SVG_BYTES = 2 * 1024 * 1024;
const SVG_NS = 'http://www.w3.org/2000/svg';
const EDITOR_NS = /inkscape|sodipodi|illustrator|adobe\.com|ns\.adobe|bohemiancoding\.com|serif\.com|creativecommons|purl\.org\/dc|w3\.org\/1999\/02\/22-rdf/i;
/** Attributes that must keep more decimals: 0 to 1 values and small widths. */
const MIN_PRECISION: Record<string, number> = { opacity: 3, 'fill-opacity': 3, 'stroke-opacity': 3, offset: 3, 'stroke-width': 2, 'stroke-miterlimit': 2, 'stroke-dashoffset': 2 };
const NUMERIC_ATTRS = new Set(['d', 'points', 'transform', 'x', 'y', 'cx', 'cy', 'r', 'rx', 'ry', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'stroke-width', 'stroke-miterlimit', 'opacity', 'fill-opacity', 'stroke-opacity', 'offset', 'dx', 'dy', 'stroke-dashoffset']);
const KEEP_SPACE_IN = new Set(['text', 'tspan', 'textpath', 'style', 'script', 'title', 'desc', 'pre']);

/** Rounds every number in a string (path data, a transform list, a length) and trims trailing zeros. */
export function roundNumbers(value: string, precision: number): string {
  return value.replace(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi, (m) => {
    const n = Number(m);
    if (!Number.isFinite(n)) return m;
    const r = Number(n.toFixed(precision));
    return String(Object.is(r, -0) ? 0 : r);
  });
}

const NUM = /^[\s,]*(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/i;
const FLAG = /^[\s,]*([01])/;

/** Path data: like roundNumbers, but arc commands keep their one-character flags (a1 1 0 0150 5 means flags 0, 1 then 50, 5). */
export function roundPath(d: string, precision: number): string {
  const parts = d.split(/([a-zA-Z])/);
  let out = '';
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!/^[aA]$/.test(part)) { out += /^[a-zA-Z]$/.test(part) ? part : roundNumbers(part, precision); continue; }
    out += part;
    let rest = parts[++i] ?? '';
    const nums: string[] = [];
    let ok = true;
    while (rest.trim() !== '' && ok) {
      for (let k = 0; k < 7 && ok; k++) {
        const m = (k === 3 || k === 4 ? FLAG : NUM).exec(rest);
        if (!m) { ok = false; break; }
        nums.push(k === 3 || k === 4 ? m[1] : roundNumbers(m[1], precision));
        rest = rest.slice(m[0].length);
      }
    }
    // If anything looked odd, keep the original text rather than risk changing the shape.
    out += ok ? nums.join(' ') : parts[i];
  }
  return out;
}

const byteLength = (s: string) => new TextEncoder().encode(s).length;

function localName(el: Element): string {
  return (el.localName || el.tagName).toLowerCase();
}

export function optimizeSvg(source: string, options: SvgOptions = DEFAULT_SVG_OPTIONS): SvgResult {
  const inputBytes = byteLength(source);
  if (source.trim() === '') throw new ToolError('Paste or choose an SVG to optimize it.', 'empty');
  if (inputBytes > MAX_SVG_BYTES) throw new ToolError('This SVG is too large for this page (limit 2 MB).', 'too_large');
  if (/<!ENTITY/i.test(source)) throw new ToolError('SVG files that define their own entities are not supported.', 'svg_invalid');
  const invalid = () => new ToolError('This is not a valid SVG. Check that it starts with <svg> and every tag is closed.', 'svg_invalid');

  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  } catch {
    throw invalid();
  }
  const root = doc.documentElement;
  if (!root || doc.getElementsByTagName('parsererror').length > 0 || localName(root) !== 'svg') throw invalid();

  const precision = Math.min(6, Math.max(0, Math.round(options.precision)));
  doc.doctype?.remove?.();

  // Pass 1: collect what is referred to by id, so unused ids can go.
  const referenced = new Set<string>();
  const scan = (text: string) => {
    for (const m of text.matchAll(/#([^\s)"'#;,]+)/g)) referenced.add(m[1]);
  };
  const all = Array.from(doc.getElementsByTagName('*'));
  let hasInlineCode = false;
  for (const el of all) {
    const n = localName(el);
    if (n === 'style' || n === 'script') {
      hasInlineCode = true;
      scan(el.textContent ?? '');
    }
    for (const a of Array.from(el.attributes)) {
      scan(a.value);
      // Bare id references: aria-labelledby="t1 t2", SMIL begin="btn.click", label for=.
      if (/^(aria-labelledby|aria-describedby|aria-controls|begin|end|for)$/.test(a.name)) for (const t of a.value.split(/[\s;.]+/)) if (t) referenced.add(t);
    }
  }

  // Pass 2: remove what is not wanted.
  const drop: Node[] = [];
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 8 && options.removeMetadata) { drop.push(child); continue; }
      if (child.nodeType === 7 && options.removeMetadata && (child as ProcessingInstruction).target !== 'xml-stylesheet') { drop.push(child); continue; }
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      const name = localName(el);
      const foreign = el.namespaceURI !== SVG_NS;
      if (options.removeMetadata && (name === 'metadata' || (foreign && EDITOR_NS.test(el.namespaceURI ?? '')))) { drop.push(el); continue; }
      if (options.removeScripts && /^(set|animate|animatetransform|animatemotion)$/.test(name) && /href/i.test(el.getAttribute('attributeName') ?? '')) { drop.push(el); continue; }
      if (options.removeScripts && (name === 'script' || name === 'foreignobject')) { drop.push(el); continue; }
      if (options.removeTitles && (name === 'title' || name === 'desc') && el.namespaceURI === SVG_NS) { drop.push(el); continue; }
      for (const a of Array.from(el.attributes)) {
        const an = a.name.toLowerCase();
        if (options.removeScripts) {
          if (an.startsWith('on')) { el.removeAttributeNode(a); continue; }
          if (a.localName === 'href') {
            // Browsers ignore tabs, newlines and other control characters inside a URL scheme.
            const url = a.value.replace(/[\u0000-\u0020]/g, '');
            if (/^javascript:/i.test(url) || (/^(a|use)$/.test(name) && /^data:/i.test(url))) { el.removeAttributeNode(a); continue; }
          }
        }
        if (options.removeMetadata) {
          const editorNs = a.namespaceURI && EDITOR_NS.test(a.namespaceURI);
          const editorDecl = (an.startsWith('xmlns:') || an === 'xmlns') && a.value !== SVG_NS && a.value !== 'http://www.w3.org/1999/xlink' && EDITOR_NS.test(a.value);
          if (editorNs || editorDecl || /^(sodipodi|inkscape):/.test(an)) { el.removeAttributeNode(a); continue; }
        }
        if (an === 'id' && options.removeUnusedIds && !hasInlineCode && !referenced.has(a.value)) { el.removeAttributeNode(a); continue; }
        if (an === 'd') a.value = roundPath(a.value, precision);
        else if (NUMERIC_ATTRS.has(an)) a.value = roundNumbers(a.value, Math.max(precision, MIN_PRECISION[an] ?? 0));
      }
      walk(el);
    }
  };
  walk(doc);
  for (const n of drop) n.parentNode?.removeChild(n);

  // Pass 3: whitespace between tags, and empty groups.
  const tidy = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3 && /^\s*$/.test(child.nodeValue ?? '') && !KEEP_SPACE_IN.has(localName(node as Element)) && (node as Element).getAttribute?.('xml:space') !== 'preserve') {
        node.removeChild(child);
      } else if (child.nodeType === 1) tidy(child);
    }
  };
  tidy(root);
  for (let pass = 0; pass < 3; pass++) {
    for (const el of Array.from(root.getElementsByTagName('*'))) {
      const n = localName(el);
      if ((n === 'g' || n === 'defs') && el.childNodes.length === 0 && el.attributes.length === 0) el.parentNode?.removeChild(el);
    }
  }

  const text = new XMLSerializer().serializeToString(doc).trim();
  return { text, inputBytes, outputBytes: byteLength(text) };
}

export const percentSaved = (r: SvgResult): number => (r.inputBytes === 0 ? 0 : Math.max(0, Math.round((1 - r.outputBytes / r.inputBytes) * 100)));
