import { describe, expect, it } from 'vitest';
import { parseOds } from './ods';
import { formatKind, parseDecimal, serialToIso } from './sheet-dates';
import { decodeCsv } from './sheet-encoding';
import { cellText } from './sheet-export';
import { DEFAULT_LIMITS, SheetError } from './sheet-model';
import { safeSheetName, sheetXml } from './xlsx-write';
import { decodeXml, scanXml } from './xml-scan';

const ods = (cells: string) => `<office:document-content><office:body><office:spreadsheet><table:table table:name="S"><table:table-row>${cells}</table:table-row></table:table></office:spreadsheet></office:body></office:document-content>`;
const readOds = (cells: string) => parseOds(ods(cells), 0, DEFAULT_LIMITS).data!.rows;

describe('review fixes', () => {
  it('serialToIso never returns NaN text', () => {
    for (const k of ['date', 'datetime'] as const) {
      expect(serialToIso(1e12, k, true)).toBeNull();
      expect(serialToIso(1e12, k, false)).toBeNull();
      expect(serialToIso(Infinity, k, true)).toBeNull();
    }
    expect(serialToIso(0, 'date', true)).toBe('1904-01-01');
  });

  it('writes floats without binary noise', () => {
    expect(cellText(0.1 + 0.2)).toBe('0.3');
    expect(cellText(1 / 3)).toBe('0.333333333333333');
    expect(cellText(1e21)).toBe('1e+21');
    expect(cellText(1e-7)).toBe('1e-7');
    expect(cellText(42)).toBe('42');
  });

  it('ignores xmlns and keeps the first duplicate local name', () => {
    let seen: Record<string, string> = {};
    scanXml('<a xmlns="u" xmlns:x="v" x:k="1" y:k="2" k="3"/>', { open: (_n, a) => { seen = { ...a }; }, close() { /* */ }, text() { /* */ } });
    expect(seen['xmlns']).toBeUndefined();
    expect(seen['x']).toBeUndefined();
    expect(seen['k']).toBe('1');
    expect(seen['y:k']).toBe('2');
  });

  it('prefers office:value-type over calcext:value-type', () => {
    expect(readOds('<table:table-cell calcext:value-type="string" office:value-type="float" office:value="2"/>')).toEqual([[2]]);
  });

  it('parses numbers strictly', () => {
    for (const s of ['0x1A', '0b11', '0o7', ' ', '', 'Infinity', '1e', '1,5']) expect(parseDecimal(s)).toBeNull();
    expect(parseDecimal(' 1.5e3 ')).toBe(1500);
    expect(parseDecimal('-.5')).toBe(-0.5);
    expect(readOds('<table:table-cell office:value-type="float" office:value="0x1A"/>')).toEqual([['0x1A']]);
  });

  it('classifies elapsed formats as time', () => {
    expect(formatKind('[mm]')).toBe('elapsed');
    expect(formatKind('[m]')).toBe('elapsed');
    expect(formatKind('[h]:mm:ss')).toBe('elapsed');
    expect(formatKind('[ss]')).toBe('elapsed');
    expect(formatKind('mm-dd')).toBe('date');
  });

  it('decodes CSV bytes by BOM, UTF-8 and fallback', () => {
    const utf8 = decodeCsv(new TextEncoder().encode('é'));
    expect(utf8).toMatchObject({ text: 'é', encoding: 'utf-8', guessed: false, lossy: false });
    expect(decodeCsv(new Uint8Array([0xef, 0xbb, 0xbf, 0x61])).text).toBe('a');
    expect(decodeCsv(new Uint8Array([0xff, 0xfe, 0x61, 0x00])).text).toBe('a');
    const cp1251 = new Uint8Array([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]);
    const guess = decodeCsv(cp1251);
    expect(guess).toMatchObject({ encoding: 'windows-1252', guessed: true });
    expect(decodeCsv(cp1251, 'windows-1251').text).toBe('Привет');
    expect(decodeCsv(new Uint8Array([0x61, 0xef, 0xbf, 0xbd])).lossy).toBe(true);
  });

  it('honours only utf-8 and utf-16 XML encodings', () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(decodeXml(enc('<?xml version="1.0" encoding="UTF-8"?><a/>'))).toContain('<a/>');
    expect(() => decodeXml(enc('<?xml version="1.0" encoding="ISO-8859-1"?><a/>'))).toThrow(SheetError);
    const u16 = new Uint8Array([0xff, 0xfe, ...Array.from('<?xml version="1.0" encoding="utf-16"?><a/>').flatMap((c) => [c.charCodeAt(0), 0])]);
    expect(decodeXml(u16)).toContain('<a/>');
  });

  it('escapes sheet names only for & < > " and rejects History', () => {
    expect(safeSheetName('History')).toBe('Sheet1');
    expect(safeSheetName('history')).toBe('Sheet1');
    expect(safeSheetName('Histories')).toBe('Histories');
    expect(sheetXml([['a']], { detectNumbers: false, boldHeader: false, sheetName: 'x' })).toContain('<c');
  });

  it('ignores frames, text boxes and nested tables inside an ODS cell', () => {
    const cell = '<table:table-cell office:value-type="string"><text:p>real</text:p><draw:frame><draw:text-box><text:p>boxed</text:p></draw:text-box></draw:frame>'
      + '<table:table><table:table-row><table:table-cell><text:p>sub</text:p></table:table-cell></table:table-row></table:table></table:table-cell><table:table-cell office:value-type="string"><text:p>next</text:p></table:table-cell>';
    expect(readOds(cell)).toEqual([['real', 'next']]);
  });
});
