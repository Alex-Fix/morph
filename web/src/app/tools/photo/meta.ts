import type { ExifItem } from './exif';

/**
 * Reads the other hidden details a JPEG can carry: XMP (an XML packet, the Adobe/Lightroom/phone way) and IPTC-IIM
 * (the older news-photo block). Pure and defensive: bad data gives fewer items, never an error.
 */

const MAX_TEXT = 200;
const MAX_LIST = 20;

// Control, bidirectional and zero-width characters are dropped, so a value cannot disguise itself on screen.
const clean = (s: string) => s.slice(0, MAX_TEXT * 2).replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);

interface Segment { marker: number; start: number; end: number }

/** The APPn segments before the image data: where each one's payload (after the length) starts and ends. */
function segments(v: DataView): Segment[] {
  const out: Segment[] = [];
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return out;
  let p = 2;
  while (p + 4 <= v.byteLength && out.length < 256) {
    if (v.getUint8(p) !== 0xff) break;
    const marker = v.getUint8(p + 1);
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0xff) { p++; continue; }
    const len = v.getUint16(p + 2);
    if (len < 2) break;
    out.push({ marker, start: p + 4, end: Math.min(v.byteLength, p + 2 + len) });
    p += 2 + len;
  }
  return out;
}

const ascii = (v: DataView, at: number, n: number): string => {
  let s = '';
  for (let i = 0; i < n && at + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(at + i));
  return s;
};

function decode(bytes: Uint8Array): string {
  let t = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  if (t.includes('�')) t = new TextDecoder('windows-1252').decode(bytes);
  return t;
}

// ---- IPTC-IIM (APP13, "Photoshop 3.0", 8BIM resource 0x0404) ----

const IPTC: Record<number, [string, boolean]> = {
  5: ['Title', false], 25: ['Keywords', false], 55: ['Date created', true], 80: ['Photographer', true], 85: ['Photographer title', true],
  40: ['Instructions', false], 105: ['Headline', false], 90: ['City', true], 92: ['Sublocation', true], 95: ['State or region', true], 101: ['Country', true], 110: ['Credit', true], 115: ['Source', true],
  116: ['Copyright', true], 120: ['Caption', true], 122: ['Caption writer', true],
};

export function readIptc(buf: ArrayBuffer): ExifItem[] {
  const items: ExifItem[] = [];
  try {
    const v = new DataView(buf);
    for (const s of segments(v)) {
      if (s.marker !== 0xed || ascii(v, s.start, 14) !== 'Photoshop 3.0\0') continue;
      let p = s.start + 14;
      while (p + 12 <= s.end && ascii(v, p, 4) === '8BIM') {
        const id = v.getUint16(p + 4);
        const nameLen = v.getUint8(p + 6);
        let q = p + 7 + nameLen;
        if ((nameLen + 1) % 2 === 1) q++; // the name is padded to an even length
        if (q + 4 > s.end) break;
        const size = v.getUint32(q);
        q += 4;
        const dataEnd = q + size;
        if (dataEnd > s.end) break;
        if (id === 0x0404) items.push(...iim(v, q, dataEnd));
        p = dataEnd + (size % 2);
      }
    }
  } catch {
    return items;
  }
  return items;
}

function iim(v: DataView, from: number, to: number): ExifItem[] {
  const single = new Map<number, string>();
  const keywords: string[] = [];
  let p = from;
  let n = 0;
  while (p + 5 <= to && v.getUint8(p) === 0x1c && n++ < 500) {
    const rec = v.getUint8(p + 1), ds = v.getUint8(p + 2);
    let len = v.getUint16(p + 3);
    let at = p + 5;
    if (len & 0x8000) { // extended length: the next bytes hold the real length
      const lb = len & 0x7fff;
      if (lb > 4 || at + lb > to) break;
      len = 0;
      for (let i = 0; i < lb; i++) len = len * 256 + v.getUint8(at + i);
      at += lb;
    }
    if (at + len > to) break;
    if (rec === 2 && len > 0 && IPTC[ds]) {
      const t = clean(decode(new Uint8Array(v.buffer, v.byteOffset + at, Math.min(len, 1000))));
      if (t) { if (ds === 25) { if (keywords.length < MAX_LIST) keywords.push(t); } else if (!single.has(ds)) single.set(ds, t); }
    }
    p = at + len;
  }
  const out: ExifItem[] = [];
  for (const [ds, t] of single) out.push({ label: IPTC[ds][0], value: t, sensitive: IPTC[ds][1], source: 'IPTC' });
  if (keywords.length) out.push({ label: 'Keywords', value: keywords.join(', '), sensitive: false, source: 'IPTC' });
  return out;
}

// ---- XMP ----

const decodeEntities = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => { const c = parseInt(h, 16); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : ''; })
  .replace(/&#(\d+);/g, (_, d) => { const c = Number(d); return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : ''; })
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const XMP_PROPS: { name: string; label: string; sensitive: boolean; list?: boolean }[] = [
  { name: 'dc:title', label: 'Title', sensitive: false },
  { name: 'dc:description', label: 'Description', sensitive: true },
  { name: 'dc:creator', label: 'Creator', sensitive: true, list: true },
  { name: 'dc:rights', label: 'Rights', sensitive: true },
  { name: 'dc:subject', label: 'Keywords', sensitive: true, list: true },
  { name: 'Iptc4xmpExt:PersonInImage', label: 'People in the image', sensitive: true, list: true },
  { name: 'Iptc4xmpCore:CiEmailWork', label: 'Contact email', sensitive: true },
  { name: 'Iptc4xmpCore:CiTelWork', label: 'Contact phone', sensitive: true },
  { name: 'photoshop:DateCreated', label: 'Created', sensitive: true },
  { name: 'xmp:ModifyDate', label: 'Modified', sensitive: false },
  { name: 'photoshop:Headline', label: 'Headline', sensitive: false },
  { name: 'xmp:CreatorTool', label: 'Made with', sensitive: false },
  { name: 'xmp:CreateDate', label: 'Created', sensitive: true },
  { name: 'photoshop:Credit', label: 'Credit', sensitive: true },
  { name: 'photoshop:Source', label: 'Source', sensitive: true },
  { name: 'photoshop:City', label: 'City', sensitive: true },
  { name: 'photoshop:State', label: 'State or region', sensitive: true },
  { name: 'photoshop:Country', label: 'Country', sensitive: true },
  { name: 'Iptc4xmpCore:Location', label: 'Location', sensitive: true },
  { name: 'xmpRights:WebStatement', label: 'Rights web page', sensitive: false },
  { name: 'aux:SerialNumber', label: 'Camera serial number', sensitive: true },
  { name: 'aux:LensSerialNumber', label: 'Lens serial number', sensitive: true },
  { name: 'exif:GPSLatitude', label: 'Latitude', sensitive: true },
  { name: 'exif:GPSLongitude', label: 'Longitude', sensitive: true },
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\:]/g, '\\$&');

/** Values of one property: written as an attribute, as a plain element, or as a list (rdf:li) inside it. */
function xmpValues(xml: string, name: string): string[] {
  const n = esc(name);
  const out: string[] = [];
  const attr = new RegExp(`\\s${n}\\s*=\\s*(?:"([^"<]{0,2000})"|'([^'<]{0,2000})')`).exec(xml);
  if (attr) out.push(attr[1] ?? attr[2]);
  const el = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]{0,20000}?)</${n}>`).exec(xml);
  if (el) {
    const found = [...el[1].matchAll(/<rdf:li((?:\s[^>]*)?)>([\s\S]*?)<\/rdf:li>/g)];
    // In a language list the x-default entry is the one to show.
    const def = found.find((m) => /xml:lang\s*=\s*["']x-default["']/i.test(m[1]));
    const lis = (def ? [def] : found).map((m) => m[2]);
    if (lis.length) out.push(...lis.slice(0, MAX_LIST));
    else if (!/^\s*</.test(el[1])) out.push(el[1]);
  }
  return out;
}

export function readXmp(buf: ArrayBuffer): ExifItem[] {
  const items: ExifItem[] = [];
  try {
    const v = new DataView(buf);
    const HEAD = 'http://ns.adobe.com/xap/1.0/\0';
    for (const s of segments(v)) {
      if (s.marker !== 0xe1 || ascii(v, s.start, HEAD.length) !== HEAD) continue;
      const bytes = new Uint8Array(v.buffer, v.byteOffset + s.start + HEAD.length, s.end - s.start - HEAD.length);
      const xml = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      for (const p of XMP_PROPS) {
        if (!xml.includes(p.name)) continue; // cheap skip: most packets hold only a few of these
        const vals = [...new Set(xmpValues(xml, p.name).map((x) => clean(decodeEntities(x.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, c: string) => c.replace(/[&<]/g, (ch) => (ch === '&' ? '&amp;' : '&lt;'))).replace(/<[^>]*>/g, '')))).filter(Boolean))];
        if (vals.length) items.push({ label: p.label, value: p.list ? vals.join(', ') : vals[0], sensitive: p.sensitive, source: 'XMP' });
      }
      break;
    }
  } catch {
    return items;
  }
  return items;
}
