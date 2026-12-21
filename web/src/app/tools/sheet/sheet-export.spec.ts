import { describe, expect, it } from 'vitest';
import { DEFAULT_CSV, DEFAULT_JSON, columnName, headerKeys, protectCell, toCsv, toJson, toPreview } from './sheet-export';
import { detectDelimiter, isPlainNumber, parseCsv } from './sheet-csv';
import { buildXlsx, safeSheetName, sheetXml, xmlText } from './xlsx-write';
import { DEFAULT_LIMITS, ERR, SheetData } from './sheet-model';
import { openWorkbook } from './sheet-read';
import { bytes } from './sheet-fixtures';
import { runSheetJob } from './sheet-job';
import { zipOf, xlsxFiles } from './sheet-fixtures';

const sheet = (rows: SheetData['rows']): SheetData => ({ rows, width: rows.reduce((n, r) => Math.max(n, r.length), 0), truncated: null });
const DATA = sheet([['name', 'note', 'n'], ['Ann', 'says "hi", ok', 1.5], ['Bob', 'line\nbreak', true], ['Cy', null, null]]);

describe('CSV out', () => {
  it('quotes only when needed, with LF', () => {
    expect(toCsv(DATA, DEFAULT_CSV)).toBe('name,note,n\nAnn,"says ""hi"", ok",1.5\nBob,"line\nbreak",TRUE\nCy,,\n');
  });
  it('delimiters, CRLF and quote all', () => {
    expect(toCsv(sheet([['a;b', 'c'], ['1', '']]), { ...DEFAULT_CSV, delimiter: ';', eol: 'crlf' })).toBe('"a;b";c\r\n1;\r\n');
    expect(toCsv(sheet([['a\tb', 'c|d']]), { ...DEFAULT_CSV, delimiter: '\t' })).toBe('"a\tb"\tc|d\n');
    expect(toCsv(sheet([['a|b', 'c']]), { ...DEFAULT_CSV, delimiter: '|' })).toBe('"a|b"|c\n');
    expect(toCsv(sheet([['a', 1, null]]), { ...DEFAULT_CSV, quote: 'all' })).toBe('"a","1",""\n');
  });
  it('quotes cells with edge spaces and keeps a single empty column row', () => {
    expect(toCsv(sheet([[' a', 'b ']]), DEFAULT_CSV)).toBe('" a","b "\n');
    expect(toCsv(sheet([[null], ['x']]), DEFAULT_CSV)).toBe('""\nx\n');
  });
  it('pads short rows and writes nothing for an empty sheet', () => {
    expect(toCsv(sheet([[1, 2, 3], [4]]), DEFAULT_CSV)).toBe('1,2,3\n4,,\n');
    expect(toCsv(sheet([]), DEFAULT_CSV)).toBe('');
  });
  it('protects against formula injection only when asked, and only text', () => {
    const d = sheet([['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\tx', 'ok', -5, '=a,b']]);
    expect(toCsv(d, DEFAULT_CSV)).toBe('=1+1,+SUM(A1),-2+3,@cmd,"\tx",ok,-5,"=a,b"\n');
    expect(toCsv(d, { ...DEFAULT_CSV, protect: true })).toBe(`'=1+1,'+SUM(A1),'-2+3,'@cmd,'\tx,ok,-5,"'=a,b"\n`);
    expect(protectCell('safe')).toBe('safe');
    expect(protectCell('\r=x')).toBe("'\r=x");
  });
});

describe('JSON out', () => {
  it('array of objects from the header row, null for empty cells', () => {
    expect(toJson(DATA, DEFAULT_JSON)).toBe('[\n  {"name": "Ann", "note": "says \\"hi\\", ok", "n": 1.5},\n  {"name": "Bob", "note": "line\\nbreak", "n": true},\n  {"name": "Cy", "note": null, "n": null}\n]');
    expect(toJson(DATA, { ...DEFAULT_JSON, pretty: false })).toBe('[{"name":"Ann","note":"says \\"hi\\", ok","n":1.5},{"name":"Bob","note":"line\\nbreak","n":true},{"name":"Cy","note":null,"n":null}]');
  });
  it('array of arrays', () => {
    expect(toJson(sheet([['a', 1], [null, false]]), { shape: 'arrays', pretty: true })).toBe('[\n  ["a", 1],\n  [null, false]\n]');
    expect(toJson(sheet([['a', 1]]), { shape: 'arrays', pretty: false })).toBe('[["a",1]]');
  });
  it('makes unique, non-empty keys in column order, even odd ones', () => {
    expect(headerKeys(['a', 'a', null, ' b ', 'a'], 6)).toEqual(['a', 'a_2', 'column_3', 'b', 'a_3', 'column_6']);
    const out = toJson(sheet([['2', '1', '__proto__'], ['x', 'y', 'z']]), DEFAULT_JSON);
    expect(out).toBe('[\n  {"2": "x", "1": "y", "__proto__": "z"}\n]');
    expect(JSON.parse(out)).toHaveLength(1);
  });
  it('is [] for no data', () => {
    expect(toJson(sheet([]), DEFAULT_JSON)).toBe('[]');
    expect(toJson(sheet([['only', 'header']]), DEFAULT_JSON)).toBe('[]');
  });
});

describe('preview', () => {
  it('shows the corner with column names and totals', () => {
    const rows = Array.from({ length: 150 }, (_, r) => Array.from({ length: 40 }, (_, c) => (r === 0 ? 'x'.repeat(300) : r * c)));
    const p = toPreview(sheet(rows));
    expect([p.shownRows, p.shownCols, p.totalRows, p.totalCols]).toEqual([100, 30, 150, 40]);
    expect(p.columns.slice(0, 2)).toEqual(['A', 'B']);
    expect(p.rows[0][0]).toHaveLength(201);
    expect(columnName(26)).toBe('AA');
    expect(columnName(701)).toBe('ZZ');
    expect(columnName(702)).toBe('AAA');
  });
});

describe('CSV in', () => {
  it('parses quotes, line breaks inside quotes, CRLF, CR and a BOM', () => {
    expect(parseCsv('﻿a,b\r\n"x,1","he said ""hi"""\r"l1\nl2",\n', ',')).toEqual([['a', 'b'], ['x,1', 'he said "hi"'], ['l1\nl2', '']]);
  });
  it('keeps interior blank lines, drops trailing ones', () => {
    expect(parseCsv('a\n\nb\n\n\n', ',')).toEqual([['a'], [''], ['b']]);
    expect(parseCsv('', ',')).toEqual([]);
    expect(parseCsv('a,', ',')).toEqual([['a', '']]);
  });
  it('detects the delimiter', () => {
    expect(detectDelimiter('a;b;c\n1,2,3')).toBe(';');
    expect(detectDelimiter('a\tb\n')).toBe('\t');
    expect(detectDelimiter('"a;b;c",d\n')).toBe(',');
    expect(detectDelimiter('abc')).toBe(',');
  });
  it('refuses too much', () => {
    expect(() => parseCsv('a\n'.repeat(11), ',', { ...DEFAULT_LIMITS, maxRows: 10 })).toThrow();
    expect(() => parseCsv('a,b,c', ',', { ...DEFAULT_LIMITS, maxCols: 2 })).toThrow();
    expect(() => parseCsv('a,b\n'.repeat(5), ',', { ...DEFAULT_LIMITS, maxCells: 5 })).toThrow();
    expect(() => parseCsv('abcdef', ',', { ...DEFAULT_LIMITS, maxCsvChars: 3 })).toThrow();
  });
  it('knows which cells are plain numbers', () => {
    for (const s of ['0', '12', '-3.5', '0.25', '123456789012345']) expect(isPlainNumber(s), s).toBe(true);
    for (const s of ['007', '+1', '1e5', '1,000', '', '-', '.5', '5.', '1234567890123456', '-0', ' 1', '0x10']) expect(isPlainNumber(s), s).toBe(false);
  });
});

describe('xlsx writer', () => {
  it('round trips text, numbers, empty cells, odd characters and formulas-as-text', async () => {
    const rows = [['id', 'name', 'amount'], ['007', '=1+1', '12.50'], ['2', ' padded ', '-3'], ['3', 'a\u0001b\r\n_x0041_ <&>"', ''], ['', '', '9999999999999999999']];
    const blob = buildXlsx(rows, { detectNumbers: true, boldHeader: true, sheetName: 'Data' });
    const wb = await openWorkbook(await bytes(blob));
    expect(wb.sheets).toEqual([{ index: 0, name: 'Data', hidden: false }]);
    const d = await wb.readSheet(0);
    expect(d.rows).toEqual([['id', 'name', 'amount'], ['007', '=1+1', 12.5], [2, ' padded ', -3], [3, 'a\u0001b\r\n_x0041_ <&>"'], [null, null, '9999999999999999999']]);
  });
  it('writes text only when numbers are not detected, and skips empty rows', async () => {
    const wb = await openWorkbook(await bytes(buildXlsx([['1', 'x'], [], ['2']], { detectNumbers: false, boldHeader: false, sheetName: '' })));
    expect(wb.sheets[0].name).toBe('Sheet1');
    expect((await wb.readSheet(0)).rows).toEqual([['1', 'x'], [], ['2']]);
  });
  it('bolds the header through a style', () => {
    expect(sheetXml([['a'], ['b']], { detectNumbers: true, boldHeader: true, sheetName: '' })).toContain('<c r="A1" s="1" t="inlineStr">');
    expect(sheetXml([['a'], ['b']], { detectNumbers: true, boldHeader: true, sheetName: '' })).toContain('<c r="A2" t="inlineStr">');
  });
  it('cleans the sheet name and escapes xml', () => {
    expect(safeSheetName("[bad]:name*?/\\'")).toBe('bad  name');
    expect(safeSheetName('x'.repeat(50))).toHaveLength(31);
    expect(safeSheetName('   ')).toBe('Sheet1');
    expect(xmlText('a<b&"\u0000_x0041_')).toBe('a&lt;b&amp;&quot;_x0000__x005F_x0041_');
  });
  it('refuses empty data, too many rows or columns and giant cells', () => {
    const o = { detectNumbers: true, boldHeader: false, sheetName: 'S' };
    expect(() => buildXlsx([], o)).toThrow(ERR.csvEmpty);
    expect(() => buildXlsx([['a', 'b', 'c']], o, { ...DEFAULT_LIMITS, maxCols: 2 })).toThrow(ERR.csvTooBig);
    expect(() => buildXlsx([['a'], ['b']], o, { ...DEFAULT_LIMITS, maxRows: 1 })).toThrow(ERR.csvTooBig);
    expect(() => buildXlsx([['x'.repeat(32768)]], o)).toThrow(ERR.cellTooLong);
  });
});

describe('jobs', () => {
  it('opens a file, previews it, exports CSV (with BOM) and JSON, then releases', async () => {
    const files = xlsxFiles({ sheets: [{ name: 'H', state: 'hidden', xml: '<row><c t="inlineStr"><is><t>hidden</t></is></c></row>' }, { name: 'Vis', xml: '<row r="1"><c t="inlineStr"><is><t>k</t></is></c><c t="inlineStr"><is><t>v</t></is></c></row><row r="2"><c t="inlineStr"><is><t>=x</t></is></c><c><v>2</v></c></row>' }] });
    const file = new Blob([await zipOf(files) as BlobPart]);
    const o = await runSheetJob({ op: 'open', file, name: 'a.xlsx' });
    if (o.op !== 'opened') throw new Error('expected opened');
    expect(o.active).toBe(1);
    expect(o.sheets.map((s) => s.hidden)).toEqual([true, false]);
    expect(o.preview.rows).toEqual([['k', 'v'], ['=x', '2']]);
    const csv = await runSheetJob({ op: 'export', file, name: 'a.xlsx', sheet: 1, format: { kind: 'csv', options: { ...DEFAULT_CSV, bom: true, protect: true } } });
    if (csv.op !== 'export') throw new Error('expected export');
    expect(csv.text).toBe("k,v\n'=x,2\n");
    expect([...(await bytes(csv.blob)).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const json = await runSheetJob({ op: 'export', file, name: 'a.xlsx', sheet: 1, format: { kind: 'json', options: DEFAULT_JSON } });
    expect(json.op === 'export' && json.text).toBe('[\n  {"k": "=x", "v": 2}\n]');
    expect((await runSheetJob({ op: 'view', file, name: 'a.xlsx', sheet: 0 })).op).toBe('view');
    expect((await runSheetJob({ op: 'release' })).op).toBe('released');
  });
  it('turns CSV text into a workbook and reads it back', async () => {
    const r = await runSheetJob({ op: 'toXlsx', text: 'a;b\n1;"x;y"\n', delimiter: 'auto', options: { detectNumbers: true, boldHeader: true, sheetName: 'S' } });
    if (r.op !== 'xlsx') throw new Error('expected xlsx');
    expect([r.rows, r.cols, r.delimiter]).toEqual([2, 2, ';']);
    const d = await (await openWorkbook(await bytes(r.blob))).readSheet(0);
    expect(d.rows).toEqual([['a', 'b'], [1, 'x;y']]);
    await expect(runSheetJob({ op: 'toXlsx', text: '  \n', delimiter: ',', options: { detectNumbers: true, boldHeader: true, sheetName: 'S' } })).rejects.toMatchObject({ message: ERR.csvEmpty });
  });
});
