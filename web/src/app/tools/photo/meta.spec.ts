import { describe, expect, it } from 'vitest';
import { readExif } from './exif';
import { readIptc, readXmp } from './meta';

const enc = new TextEncoder();
const bytes = (...parts: (number[] | Uint8Array)[]) => Uint8Array.from(parts.flatMap((p) => [...p]));
const be16 = (n: number) => [n >> 8, n & 255];
const seg = (marker: number, payload: Uint8Array) => bytes([0xff, marker], be16(payload.length + 2), payload);
const jpeg = (...segs: Uint8Array[]) => bytes([0xff, 0xd8], ...segs, [0xff, 0xd9]).buffer as ArrayBuffer;

const xmpSeg = (xml: string) => seg(0xe1, bytes(enc.encode('http://ns.adobe.com/xap/1.0/\0'), enc.encode(xml)));

const dataset = (ds: number, text: string) => { const b = enc.encode(text); return bytes([0x1c, 2, ds], be16(b.length), b); };
const iptcSeg = (...sets: Uint8Array[]) => {
  const data = bytes(...sets);
  const res = bytes(enc.encode('8BIM'), be16(0x0404), [0, 0], [0, 0, data.length >> 8, data.length & 255].slice(0, 0), new Uint8Array([0, 0, (data.length >> 8) & 255, data.length & 255]), data, data.length % 2 ? [0] : []);
  return seg(0xed, bytes(enc.encode('Photoshop 3.0\0'), res));
};

const XMP = `<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmp:CreatorTool="Lightroom 13" photoshop:City="Gda&#324;sk" photoshop:Country="Poland">
<dc:creator><rdf:Seq><rdf:li>Alex &amp; Co</rdf:li></rdf:Seq></dc:creator>
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Harbour at dawn</rdf:li></rdf:Alt></dc:title>
<dc:subject><rdf:Bag><rdf:li>harbour</rdf:li><rdf:li>sea</rdf:li></rdf:Bag></dc:subject>
</rdf:Description></rdf:RDF></x:xmpmeta>`;

describe('readXmp', () => {
  it('reads attributes, simple values and lists', () => {
    const items = readXmp(jpeg(xmpSeg(XMP)));
    const get = (l: string) => items.find((i) => i.label === l);
    expect(get('Made with')?.value).toBe('Lightroom 13');
    expect(get('City')).toMatchObject({ value: 'Gdańsk', sensitive: true });
    expect(get('Creator')?.value).toBe('Alex & Co');
    expect(get('Title')?.value).toBe('Harbour at dawn');
    expect(get('Keywords')?.value).toBe('harbour, sea');
  });
  it('gives nothing for a file without XMP or with broken XML', () => {
    expect(readXmp(jpeg())).toEqual([]);
    expect(readXmp(jpeg(xmpSeg('<dc:creator><rdf:Seq><rdf:li>unclosed')))).toEqual([]);
    expect(readXmp(new ArrayBuffer(3))).toEqual([]);
  });
  it('strips control and direction characters and caps length', () => {
    const items = readXmp(jpeg(xmpSeg(`<x xmlns:dc="d"><dc:rights><rdf:Alt><rdf:li>A‮B\u0000${'x'.repeat(500)}</rdf:li></rdf:Alt></dc:rights></x>`)));
    expect(items[0].value.startsWith('A B')).toBe(true);
    expect(items[0].value.length).toBeLessThanOrEqual(200);
  });
  it('does not read past a truncated segment', () => {
    const full = new Uint8Array(jpeg(xmpSeg(XMP)));
    expect(() => readXmp(full.slice(0, 100).buffer)).not.toThrow();
  });
});

describe('readIptc', () => {
  it('reads title, photographer, place and keywords', () => {
    const items = readIptc(jpeg(iptcSeg(dataset(5, 'Harbour'), dataset(80, 'Alex'), dataset(90, 'Gdańsk'), dataset(101, 'Poland'), dataset(25, 'sea'), dataset(25, 'boats'))));
    const get = (l: string) => items.find((i) => i.label === l);
    expect(get('Title')?.value).toBe('Harbour');
    expect(get('Photographer')).toMatchObject({ value: 'Alex', sensitive: true });
    expect(get('City')?.value).toBe('Gdańsk');
    expect(get('Keywords')?.value).toBe('sea, boats');
  });
  it('survives garbage and truncation', () => {
    const good = new Uint8Array(jpeg(iptcSeg(dataset(5, 'Harbour'))));
    for (let n = 0; n < good.length; n += 3) expect(() => readIptc(good.slice(0, n).buffer)).not.toThrow();
    expect(readIptc(jpeg(seg(0xed, enc.encode('Photoshop 3.0\0nonsense'))))).toEqual([]);
  });
});

describe('readExif with XMP and IPTC', () => {
  it('shows them even when there is no EXIF block and does not repeat items', () => {
    const r = readExif(jpeg(xmpSeg(XMP), iptcSeg(dataset(90, 'Gdańsk'))));
    expect(r.items.map((i) => i.label)).toEqual(expect.arrayContaining(['City', 'Creator']));
    expect(r.items.filter((i) => i.label === 'City').length).toBe(1);
    expect(new Set(r.items.map((i) => i.label + i.value)).size).toBe(r.items.length);
  });
});

describe('more metadata', () => {
  it('reads people, contact details, single-quoted attributes and CDATA', () => {
    const xml = `<x xmlns:dc="d"><rdf:Description Iptc4xmpCore:CiEmailWork='a@b.test'><Iptc4xmpExt:PersonInImage><rdf:Bag><rdf:li>Ann</rdf:li><rdf:li>Bo</rdf:li></rdf:Bag></Iptc4xmpExt:PersonInImage><dc:rights><rdf:Alt><rdf:li><![CDATA[(c) A & B]]></rdf:li></rdf:Alt></dc:rights></rdf:Description></x>`;
    const items = readXmp(jpeg(xmpSeg(xml)));
    const get = (l: string) => items.find((i) => i.label === l);
    expect(get('People in the image')?.value).toBe('Ann, Bo');
    expect(get('Contact email')).toMatchObject({ value: 'a@b.test', sensitive: true });
    expect(get('Rights')?.value).toBe('(c) A & B');
  });
  it('reads IPTC with an extended-length dataset and a UTF-8 value', () => {
    const long = 'x'.repeat(300);
    const b = enc.encode(long);
    const ext = bytes([0x1c, 2, 120], be16(0x8002), [0, 0, b.length >> 8, b.length & 255].slice(2), b);
    const items = readIptc(jpeg(iptcSeg(ext, dataset(90, 'Łódź'))));
    expect(items.find((i) => i.label === 'Caption')?.value.length).toBeGreaterThan(100);
    expect(items.find((i) => i.label === 'City')?.value).toBe('Łódź');
  });
  it('stays quick on a hostile packet', () => {
    const t = Date.now();
    readXmp(jpeg(xmpSeg('<dc:title '.repeat(6000))));
    expect(Date.now() - t).toBeLessThan(1500);
  });
});

describe('language lists and repeated facts', () => {
  it('shows the x-default title even when another language comes first', () => {
    const xml = '<x><dc:title><rdf:Alt><rdf:li xml:lang="de">Nur Deutsch</rdf:li><rdf:li xml:lang="x-default">Default</rdf:li></rdf:Alt></dc:title></x>';
    expect(readXmp(jpeg(xmpSeg(xml)))[0].value).toBe('Default');
  });
  it('shows an author or rights line once even when the field names differ', () => {
    const xml = '<x><dc:creator><rdf:Seq><rdf:li>Jane Doe</rdf:li></rdf:Seq></dc:creator></x>';
    const r = readExif(jpeg(xmpSeg(xml), iptcSeg(dataset(80, 'Jane Doe'))));
    expect(r.items.filter((i) => i.value === 'Jane Doe').length).toBe(1);
  });
});
