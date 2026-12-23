/** Reads the XML parts of a .docx with their namespaces. What a file calls its prefixes does not matter. Every part is untrusted. */
import { DOMParser } from '@xmldom/xmldom';
import { unreadableDocx } from './docx-file';

export type XmlElement = Element;
type XmlNode = Node;

/** The names used here for the namespaces of Word files, in both forms of the format. Elements of any other namespace have no name. */
const NAMESPACES: Readonly<Record<string, string>> = {
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main': 'w', 'http://purl.oclc.org/ooxml/wordprocessingml/main': 'w',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships': 'r', 'http://purl.oclc.org/ooxml/officeDocument/relationships': 'r',
  'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing': 'wp', 'http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing': 'wp',
  'http://schemas.openxmlformats.org/drawingml/2006/main': 'a', 'http://purl.oclc.org/ooxml/drawingml/main': 'a',
  'http://schemas.openxmlformats.org/drawingml/2006/picture': 'pic', 'http://purl.oclc.org/ooxml/drawingml/picture': 'pic',
  'http://schemas.openxmlformats.org/officeDocument/2006/math': 'm', 'http://purl.oclc.org/ooxml/officeDocument/math': 'm',
  'http://schemas.openxmlformats.org/package/2006/relationships': 'rel',
  'http://schemas.openxmlformats.org/markup-compatibility/2006': 'mc',
  'urn:schemas-microsoft-com:vml': 'v',
  'http://schemas.microsoft.com/office/word/2010/wordml': 'w14',
};

/** No real document comes near this. Deeper ones are made to be slow. */
const MAX_DEPTH = 500;

/** The root element. Anything the parser complains about makes the file unreadable: guessing could show what the author hid. */
export function parseXml(xml: string): XmlElement {
  let broken = false;
  const root = new DOMParser({ errorHandler: () => { broken = true; } }).parseFromString(xml.replace(/^\uFEFF/, ''), 'text/xml')?.documentElement;
  if (broken) throw unreadableDocx();
  if (!root) throw unreadableDocx();
  let depth = 0;
  for (let n: XmlNode | null = root; n;) {
    if (n.firstChild) { n = n.firstChild; if (++depth > MAX_DEPTH) throw unreadableDocx(); continue; }
    while (n && n !== root && !n.nextSibling) { n = n.parentNode; depth--; }
    n = !n || n === root ? null : n.nextSibling;
  }
  return root;
}

/** "w:p", whatever the file calls it. Empty for elements this tool does not know. */
export function nameOf(e: XmlElement): string {
  const ns = e.namespaceURI;
  return ns && Object.hasOwn(NAMESPACES, ns) ? `${NAMESPACES[ns]}:${e.localName}` : '';
}

export function* elements(parent: XmlElement | undefined): Generator<XmlElement> {
  for (let n = parent?.firstChild ?? null; n; n = n.nextSibling) if (n.nodeType === 1) yield n as XmlElement;
}

/** The children with a name, also those that a file offers as alternatives (`mc:AlternateContent`). */
export function* children(parent: XmlElement | undefined, name: string): Generator<XmlElement> {
  for (const e of elements(parent)) {
    const n = nameOf(e);
    if (n === name) yield e;
    else if (n === 'mc:AlternateContent' || n === 'mc:Choice' || n === 'mc:Fallback') yield* children(e, name);
  }
}

export function child(parent: XmlElement | undefined, name: string): XmlElement | undefined {
  for (const e of children(parent, name)) return e;
  return undefined;
}

/** An attribute in the namespace of a known name ("w:val"), or without one ("cx"). */
export function attrOf(e: XmlElement | undefined, name: string): string | undefined {
  if (!e) return undefined;
  const colon = name.indexOf(':');
  const local = name.slice(colon + 1);
  for (let i = 0; i < e.attributes.length; i++) {
    const a = e.attributes[i];
    if (a.localName !== local && a.name !== local) continue;
    const ns = a.namespaceURI ? NAMESPACES[a.namespaceURI] : undefined;
    if (colon < 0 ? !a.namespaceURI : ns === name.slice(0, colon)) return a.value;
  }
  return undefined;
}

/** Every element below `root`, in reading order, without recursion. */
export function* everything(root: XmlElement): Generator<XmlElement> {
  let n: XmlNode | null = root;
  while (n) {
    if (n.nodeType === 1) yield n as XmlElement;
    if (n.firstChild) { n = n.firstChild; continue; }
    while (n && n !== root && !n.nextSibling) n = n.parentNode;
    n = !n || n === root ? null : n.nextSibling;
  }
}

/** On, off, or not said. */
export function toggle(e: XmlElement | undefined): boolean | undefined {
  return e ? !/^(false|0|off|none)$/i.test(attrOf(e, 'w:val') ?? '') : undefined;
}

/** The same for one of the switches that hide something, in all the places it can stand: one that says "hidden" is enough. */
export function anyOn(parents: Iterable<XmlElement>, name: string): boolean | undefined {
  let said: boolean | undefined;
  for (const p of parents) for (const e of children(p, name)) said = said === true || toggle(e) === true;
  return said;
}

export const escapeXml = (s: string) => s.replace(/[&<>"\r\n\t]/g, (c) => `&#${c.charCodeAt(0)};`);
