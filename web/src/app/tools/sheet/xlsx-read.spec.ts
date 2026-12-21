import { describe, expect, it } from 'vitest';
import { builtinDateKind, formatKind, serialToIso } from './sheet-dates';
import { DEFAULT_LIMITS, ERR, SheetError } from './sheet-model';
import { openWorkbook } from './sheet-read';
import { SheetZip, deflateRaw } from './sheet-zip';
import { scanXml } from './xml-scan';
import { xlsxFiles, zipOf } from './sheet-fixtures';
import { unescapeXString, columnIndex } from './ooxml';
import { crc32 } from '../../core/files/zip';

const STYLES = '<numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/><numFmt numFmtId="165" formatCode="0.00&quot;d&quot;"/></numFmts><cellXfs count="5"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="21"/></cellXfs>';

async function read(files: Record<string, string>, sheet = 0, limits = DEFAULT_LIMITS) {
  const wb = await openWorkbook(await zipOf(files), limits);
  return { wb, data: await wb.readSheet(sheet) };
}
const fails = async (p: Promise<unknown>, msg: string) => {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(SheetError);
  expect((e as SheetError).message).toBe(msg);
};

describe('dates', () => {
  it('1900 system, including the leap year bug (day 60 is 1900-02-29)', () => {
    expect(serialToIso(1, 'date')).toBe('1900-01-01');
    expect(serialToIso(59, 'date')).toBe('1900-02-28');
    expect(serialToIso(60, 'date')).toBe('1900-02-29');
    expect(serialToIso(61, 'date')).toBe('1900-03-01');
    expect(serialToIso(44927, 'date')).toBe('2023-01-01');
    expect(serialToIso(0, 'date')).toBe('1900-01-00');
    expect(serialToIso(2958465, 'date')).toBe('9999-12-31');
    expect(serialToIso(2958466, 'date')).toBeNull();
    expect(serialToIso(-1, 'date')).toBeNull();
  });
  it('1904 system', () => {
    expect(serialToIso(0, 'date', true)).toBe('1904-01-01');
    expect(serialToIso(1461, 'date', true)).toBe('1908-01-01');
    expect(serialToIso(44927 - 1462, 'date', true)).toBe('2023-01-01');
  });
  it('times, date and time, elapsed hours', () => {
    expect(serialToIso(0.5, 'time')).toBe('12:00:00');
    expect(serialToIso(44927.75, 'datetime')).toBe('2023-01-01T18:00:00');
    expect(serialToIso(1.5, 'elapsed')).toBe('36:00:00');
    expect(serialToIso(0.999999999, 'time')).toBe('00:00:00');
    expect(serialToIso(44927.999999999, 'datetime')).toBe('2023-01-02T00:00:00');
    expect(serialToIso(0.5000115740740741, 'time')).toBe('12:00:01');
  });
  it('recognises date formats', () => {
    for (const id of [14, 15, 16, 17, 22, 45, 46, 47]) expect(builtinDateKind(id), String(id)).not.toBeNull();
    for (const id of [0, 1, 9, 10, 13, 23, 37, 49, 164]) expect(builtinDateKind(id), String(id)).toBeNull();
    expect(formatKind('yyyy-mm-dd')).toBe('date');
    expect(formatKind('yyyy\\-mm\\-dd')).toBe('date');
    expect(formatKind('dd/mm/yyyy hh:mm')).toBe('datetime');
    expect(formatKind('h:mm:ss AM/PM')).toBe('time');
    expect(formatKind('[h]:mm:ss')).toBe('elapsed');
    expect(formatKind('mmm')).toBe('date');
    expect(formatKind('[$-409]d-mmm-yy')).toBe('date');
    expect(formatKind('General')).toBeNull();
    expect(formatKind('0.00')).toBeNull();
    expect(formatKind('0.00E+00')).toBeNull();
    expect(formatKind('0.00"days"')).toBeNull();
    expect(formatKind('#,##0 "m"')).toBeNull();
    expect(formatKind('[Red]0.0')).toBeNull();
  });
});

describe('xml scanner', () => {
  const run = (xml: string) => { const ev: string[] = []; scanXml(xml, { open: (n, a) => ev.push(`<${n}${Object.entries(a).map(([k, v]) => ` ${k}=${v}`).join('')}`), close: (n) => ev.push(`</${n}`), text: (s) => ev.push(`#${s}`) }); return ev; };
  it('decodes entities, CDATA, comments and prefixes', () => {
    expect(run('<?xml version="1.0"?><a:r x:id="1" q=\'&lt;&#65;&#x42;\'><!-- c --><t>a &amp; b &quot;</t><![CDATA[<raw>]]><e/></a:r>')).toEqual(['<r id=1 q=<AB', '<t', '#a & b "', '</t', '#<raw>', '<e', '</e', '</r']);
  });
  it('refuses DOCTYPE and ENTITY declarations, anywhere', () => {
    expect(() => run('<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>')).toThrow(SheetError);
    expect(() => run('<a><!-- <!ENTITY x "y"> --></a>')).toThrow(SheetError);
    expect(() => run('<!doctype html><a/>')).toThrow(SheetError);
  });
  it('refuses undefined entities, bare ampersands, bad nesting, cut input and deep nesting', () => {
    for (const x of ['<a>&x;</a>', '<a>a & b</a>', '<a>&#0;</a>', '<a><b></a></b>', '<a><b>', '<a', '<a x=1/>', '', 'text', '<a/><b/>', '<a>&#xD800;</a>'])
      expect(() => run(x), x).toThrow(SheetError);
    expect(() => scanXml('<a>'.repeat(70) + '</a>'.repeat(70), { open() { /**/ }, close() { /**/ }, text() { /**/ } }, 64)).toThrow(SheetError);
  });
});

describe('xlsx', () => {
  it('reads strings, rich text, inline strings, numbers, booleans, errors and cached formula values', async () => {
    const { wb, data } = await read(xlsxFiles({
      sheets: [{ name: 'Data', xml: '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t xml:space="preserve"> in line </t></is></c><c r="D1" t="s"><v>2</v></c></row>'
        + '<row r="2"><c r="A2"><v>1.5</v></c><c r="B2" t="b"><v>1</v></c><c r="C2" t="e"><v>#DIV/0!</v></c><c r="D2" t="str"><f>A2*2</f><v>text result</v></c><c r="E2"><f>SUM(A1:A2)</f><v>3</v></c></row>' }],
      shared: '<si><t>plain</t></si><si><r><rPr><b/></rPr><t>Rich </t></r><r><t>text</t></r><rPh sb="0" eb="1"><t>ignored</t></rPh></si><si><t>a_x000D_b _x005F_x0041_</t></si>',
    }));
    expect(wb.kind).toBe('xlsx');
    expect(data.rows).toEqual([['plain', 'Rich text', ' in line ', 'a\rb _x0041_'], [1.5, true, '#DIV/0!', 'text result', 3]]);
    expect(data.width).toBe(5);
  });
  it('puts cells where their reference says, with gaps, and drops empty rows at the end', async () => {
    const { data } = await read(xlsxFiles({ sheets: [{ name: 'S', xml: '<row r="3"><c r="C3"><v>1</v></c></row><row r="5"><c r="B5" t="inlineStr"><is><t>x</t></is></c><c r="Z5"/></row>' }] }));
    expect(data.rows).toEqual([[], [], [null, null, 1], [], [null, 'x']]);
    expect(data.width).toBe(3);
  });
  it('cells without references follow each other', async () => {
    const { data } = await read(xlsxFiles({ sheets: [{ name: 'S', xml: '<row><c><v>1</v></c><c><v>2</v></c></row><row><c><v>3</v></c></row>' }] }));
    expect(data.rows).toEqual([[1, 2], [3]]);
  });
  it('turns dates into ISO text using the styles (1900 system)', async () => {
    const { data } = await read(xlsxFiles({
      styles: STYLES,
      sheets: [{ name: 'S', xml: '<row r="1"><c r="A1" s="1"><v>44927</v></c><c r="B1" s="2"><v>60</v></c><c r="C1" s="3"><v>44927</v></c><c r="D1" s="4"><v>0.25</v></c><c r="E1" s="1"><v>44927.5</v></c><c r="F1" s="0"><v>44927</v></c><c r="G1" t="d"><v>2024-02-29T10:00:00Z</v></c></row>' }],
    }));
    expect(data.rows[0]).toEqual(['2023-01-01', '1900-02-29', 44927, '06:00:00', '2023-01-01', 44927, '2024-02-29T10:00:00Z']);
  });
  it('honours the 1904 flag', async () => {
    const { data } = await read(xlsxFiles({ date1904: true, styles: STYLES, sheets: [{ name: 'S', xml: '<row r="1"><c r="A1" s="1"><v>0</v></c><c r="B1" s="1"><v>43465</v></c></row>' }] }));
    expect(data.rows[0]).toEqual(['1904-01-01', '2023-01-01']);
  });
  it('lists sheets in tab order, marks hidden ones and skips chart sheets', async () => {
    const files = xlsxFiles({ sheets: [{ name: 'One', xml: '<row><c><v>1</v></c></row>' }, { name: 'Two', state: 'hidden', xml: '<row><c><v>2</v></c></row>' }, { name: 'Three', state: 'veryHidden', xml: '' }] });
    files['xl/workbook.xml'] = files['xl/workbook.xml'].replace('</sheets>', '<sheet name="Chart" sheetId="9" r:id="rId9"/></sheets>');
    files['xl/_rels/workbook.xml.rels'] = files['xl/_rels/workbook.xml.rels'].replace('</Relationships>', '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chartsheet" Target="chartsheets/sheet1.xml"/></Relationships>');
    const { wb } = await read(files);
    expect(wb.sheets).toEqual([{ index: 0, name: 'One', hidden: false }, { index: 1, name: 'Two', hidden: true }, { index: 2, name: 'Three', hidden: true }]);
    expect((await wb.readSheet(1)).rows).toEqual([[2]]);
    expect((await wb.readSheet(2)).rows).toEqual([]);
  });
  it('keeps the top left value of a merged range', async () => {
    const files = xlsxFiles({ sheets: [{ name: 'S', xml: '<row r="1"><c r="A1" t="inlineStr"><is><t>merged</t></is></c><c r="B1"/></row>' }] });
    files['xl/worksheets/sheet1.xml'] = files['xl/worksheets/sheet1.xml'].replace('</sheetData>', '</sheetData><mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells>');
    expect((await read(files)).data.rows).toEqual([['merged']]);
  });
  it('accepts an absolute relationship target and compressed parts, and ignores macros', async () => {
    const files = xlsxFiles({ sheets: [{ name: 'S', xml: '<row><c><v>7</v></c></row>' }] });
    files['xl/_rels/workbook.xml.rels'] = files['xl/_rels/workbook.xml.rels'].replace('worksheets/sheet1.xml', '/xl/worksheets/sheet1.xml');
    files['xl/vbaProject.bin'] = 'not run, never read';
    const wb = await openWorkbook(await zipOf(files, true));
    expect((await wb.readSheet(0)).rows).toEqual([[7]]);
  });
  it('caps rows, columns and cells with a flag', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}"><v>${i}</v></c></row>`).join('');
    const small = { ...DEFAULT_LIMITS, maxRows: 10 };
    const r1 = await read(xlsxFiles({ sheets: [{ name: 'S', xml: rows }] }), 0, small);
    expect(r1.data.rows).toHaveLength(10);
    expect(r1.data.truncated).toBe('rows');
    const r2 = await read(xlsxFiles({ sheets: [{ name: 'S', xml: '<row r="1"><c r="A1"><v>1</v></c><c r="D1"><v>1</v></c></row>' }] }), 0, { ...DEFAULT_LIMITS, maxCols: 3 });
    expect(r2.data.truncated).toBe('cols');
    expect(r2.data.width).toBe(1);
    const r3 = await read(xlsxFiles({ sheets: [{ name: 'S', xml: '<row r="1"><c r="A1"><v>1</v></c><c r="Z1"><v>1</v></c></row>' }] }), 0, { ...DEFAULT_LIMITS, maxCells: 5 });
    expect(r3.data.truncated).toBe('cells');
  });
  it('a far away cell does not allocate a huge row', async () => {
    const { data } = await read(xlsxFiles({ sheets: [{ name: 'S', xml: '<row r="99999"><c r="XFD99999"><v>1</v></c></row>' }] }));
    expect(data.rows.length).toBeLessThanOrEqual(100_000);
    expect(data.truncated).toBe('cols');
  });
  it('helpers', () => {
    expect(columnIndex('A1')).toBe(0);
    expect(columnIndex('AB12')).toBe(27);
    expect(columnIndex('12')).toBe(-1);
    expect(unescapeXString('_x0041_')).toBe('A');
  });
});

describe('bad files', () => {
  it('refuses old .xls and other files with a clear message', async () => {
    const ole = new Uint8Array(512);
    ole.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    await fails(openWorkbook(ole), ERR.oldXls);
    await fails(openWorkbook(new TextEncoder().encode('a,b\n1,2\n'.repeat(5))), ERR.notSheet);
    await fails(openWorkbook(await zipOf({ 'word/document.xml': '<a/>' })), ERR.notSheet);
    await fails(openWorkbook(await zipOf({ 'xl/workbook.bin': 'x' })), ERR.oldXls);
  });
  it('refuses a truncated or damaged zip', async () => {
    const z = await zipOf(xlsxFiles({ sheets: [{ name: 'S', xml: '<row><c><v>1</v></c></row>' }] }));
    await fails(openWorkbook(z.subarray(0, z.length - 30)), ERR.corrupt);
    await fails(openWorkbook(z.subarray(0, 40)), ERR.corrupt);
    const bad = z.slice();
    const at = new TextDecoder('latin1').decode(bad).indexOf('<row'); // change stored data: the CRC no longer matches
    bad[at + 1] ^= 0x20;
    await fails((await openWorkbook(bad)).readSheet(0), ERR.badCrc);
  });
  it('refuses a DOCTYPE or entity declaration in any part', async () => {
    const files = xlsxFiles({ sheets: [{ name: 'S', xml: '<row><c><v>1</v></c></row>' }] });
    const evil = files['xl/worksheets/sheet1.xml'].replace('<worksheet', '<!DOCTYPE x [<!ENTITY a "aaaa">]><worksheet');
    const wb = await openWorkbook(await zipOf({ ...files, 'xl/worksheets/sheet1.xml': evil }));
    await fails(wb.readSheet(0), ERR.xml);
    await fails(openWorkbook(await zipOf({ ...files, 'xl/workbook.xml': files['xl/workbook.xml'].replace('<workbook', '<!DOCTYPE x><workbook') })), ERR.xml);
    const sst = xlsxFiles({ shared: '<si><t>&a;</t></si>', sheets: [{ name: 'S', xml: '<row><c><v>1</v></c></row>' }] });
    await fails((await openWorkbook(await zipOf(sst))).readSheet(0), ERR.xml);
  });
  it('stops a zip bomb by the bytes really produced', async () => {
    const files = xlsxFiles({ sheets: [{ name: 'S', xml: '<row><c t="inlineStr"><is><t>' + 'a'.repeat(200_000) + '</t></is></c></row>' }] });
    const z = await zipOf(files, true);
    const small = { ...DEFAULT_LIMITS, ratioFloor: 1000, maxRatio: 10 };
    const wb = await openWorkbook(z, small).then((w) => w, (e: unknown) => e);
    if (wb instanceof SheetError) expect(wb.message).toBe(ERR.bomb);
    else await fails((wb as Awaited<ReturnType<typeof openWorkbook>>).readSheet(0), ERR.bomb);
  });
  it('refuses parts and totals over the limits, too many entries, and a header that lies about the size', async () => {
    const z = await zipOf(xlsxFiles({ sheets: [{ name: 'S', xml: '<row><c><v>1</v></c></row>' }] }));
    await fails(openWorkbook(z, { ...DEFAULT_LIMITS, maxPart: 50 }), ERR.bomb);
    await fails(openWorkbook(z, { ...DEFAULT_LIMITS, maxEntries: 2 }), ERR.tooMany);
    await fails(openWorkbook(z, { ...DEFAULT_LIMITS, maxInput: 100 }), ERR.tooBig);
    await fails(openWorkbook(z, { ...DEFAULT_LIMITS, maxTotal: 300 }).then((w) => w.readSheet(0)), ERR.bomb);
    // Declares 10 bytes, really inflates to far more.
    const data = new TextEncoder().encode('x'.repeat(5000));
    const { buildZip } = await import('../../core/files/zip');
    const liar = new Uint8Array(await buildZip([{ name: 'a.xml', data: await deflateRaw(data), deflated: { size: 10, crc: crc32(data) } }]).arrayBuffer());
    const zip = new SheetZip(liar, DEFAULT_LIMITS);
    await expect(zip.read('a.xml')).rejects.toMatchObject({ message: ERR.corrupt });
  });
  it('refuses duplicate part names and overlapping entries', async () => {
    const { buildZip } = await import('../../core/files/zip');
    const d = new TextEncoder().encode('<a/>');
    const dup = new Uint8Array(await buildZip([{ name: 'A.xml', data: d }, { name: 'a.xml', data: d }]).arrayBuffer());
    expect(() => new SheetZip(dup, DEFAULT_LIMITS)).toThrow(SheetError);
    // Make the second entry point at the first one's data: sum of packed sizes > the file when many entries share it.
    const many = new Uint8Array(await buildZip(Array.from({ length: 3 }, (_, i) => ({ name: `f${i}`, data: new Uint8Array(50) }))).arrayBuffer());
    const v = new DataView(many.buffer);
    let p = v.getUint32(many.length - 6, true);
    for (let i = 0; i < 3; i++) { v.setUint32(p + 20, 100_000, true); p += 46 + 2; }
    expect(() => new SheetZip(many, DEFAULT_LIMITS)).toThrow(SheetError);
  });
  it('refuses encrypted entries', async () => {
    const { buildZip } = await import('../../core/files/zip');
    const z = new Uint8Array(await buildZip([{ name: 'xl/workbook.xml', data: new Uint8Array(4) }]).arrayBuffer());
    const v = new DataView(z.buffer);
    const cd = v.getUint32(z.length - 6, true);
    v.setUint16(cd + 8, 1, true);
    await expect(new SheetZip(z, DEFAULT_LIMITS).read('xl/workbook.xml')).rejects.toMatchObject({ message: ERR.encrypted });
  });
  it('refuses a workbook without worksheets', async () => {
    await fails(openWorkbook(await zipOf({ 'xl/workbook.xml': '<workbook><sheets/></workbook>' })), ERR.noSheet);
  });
});
