import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMITS, ERR, SheetError } from './sheet-model';
import { openWorkbook } from './sheet-read';
import { odsFiles, zipOf } from './sheet-fixtures';
import { odfTime } from './sheet-dates';

const cell = (type: string, attr: string, text = '') => `<table:table-cell office:value-type="${type}" ${attr}>${text ? `<text:p>${text}</text:p>` : ''}</table:table-cell>`;
const str = (t: string) => `<table:table-cell office:value-type="string"><text:p>${t}</text:p></table:table-cell>`;
const row = (cells: string, attrs = '') => `<table:table-row ${attrs}>${cells}</table:table-row>`;
const table = (name: string, rows: string, attrs = '') => `<table:table table:name="${name}" ${attrs}>${rows}</table:table>`;

async function read(body: string, sheet = 0, limits = DEFAULT_LIMITS, styles = '') {
  const wb = await openWorkbook(await zipOf(odsFiles({ body, styles })), limits);
  return { wb, data: await wb.readSheet(sheet) };
}

describe('ods', () => {
  it('reads value types', async () => {
    const { wb, data } = await read(table('Sheet1', row(
      str('hi') + cell('float', 'office:value="1.5"', '1.5') + cell('percentage', 'office:value="0.25"', '25%') + cell('currency', 'office:value="9.99" office:currency="EUR"', '9.99 EUR')
      + cell('date', 'office:date-value="2024-02-29"', '29.02.2024') + cell('date', 'office:date-value="2024-02-29T10:30:00"') + cell('time', 'office:time-value="PT36H05M07S"')
      + cell('boolean', 'office:boolean-value="true"', 'TRUE') + cell('string', 'office:string-value="attr"') + '<table:table-cell/>' + str('x'),
    )));
    expect(wb.kind).toBe('ods');
    expect(data.rows).toEqual([['hi', 1.5, 0.25, 9.99, '2024-02-29', '2024-02-29T10:30:00', '36:05:07', true, 'attr', null, 'x']]);
  });
  it('joins paragraphs, spaces, tabs and line breaks and skips comments', async () => {
    const { data } = await read(table('S', row('<table:table-cell office:value-type="string"><text:p>a<text:s text:c="3"/>b<text:tab/>c<text:line-break/>d</text:p><text:p>second <text:span>span</text:span></text:p><office:annotation><text:p>note</text:p></office:annotation></table:table-cell>')));
    expect(data.rows).toEqual([['a   b\tc\nd\nsecond span']]);
  });
  it('handles repeated columns and rows without allocating the empty ones', async () => {
    const { data } = await read(table('S',
      row(`<table:table-cell table:number-columns-repeated="3" office:value-type="float" office:value="7"/>` + '<table:table-cell table:number-columns-repeated="1000000"/>')
      + row('<table:table-cell table:number-columns-repeated="1000000"/>', 'table:number-rows-repeated="1000000"')
      + row(str('end')) + row('<table:table-cell/>', 'table:number-rows-repeated="1048576"')));
    // The content after a million empty rows is past the 100,000 row limit: it is dropped and reported, nothing is allocated.
    expect(data.rows).toEqual([[7, 7, 7]]);
    expect(data.width).toBe(3);
    expect(data.truncated).toBe('rows');
    const near = await read(table('S', row('<table:table-cell/>', 'table:number-rows-repeated="50000"') + row(str('end')) + row('<table:table-cell/>', 'table:number-rows-repeated="1048576"')));
    expect(near.data.rows).toHaveLength(50_001);
    expect(near.data.rows[50_000]).toEqual(['end']);
    expect(near.data.truncated).toBeNull();
  });
  it('a repeated row with content is shared and capped', async () => {
    const small = { ...DEFAULT_LIMITS, maxRows: 100 };
    const { data } = await read(table('S', row(str('a') + str('b'), 'table:number-rows-repeated="1000000"')), 0, small);
    expect(data.rows).toHaveLength(100);
    expect(data.rows[99]).toEqual(['a', 'b']);
    expect(data.truncated).toBe('rows');
  });
  it('caps the total cells', async () => {
    const lim = { ...DEFAULT_LIMITS, maxCells: 50 };
    const { data } = await read(table('S', row(str('a') + str('b'), 'table:number-rows-repeated="1000"')), 0, lim);
    expect(data.rows).toHaveLength(25);
    expect(data.truncated).toBe('cells');
  });
  it('caps columns with a repeated cell with content', async () => {
    const { data } = await read(table('S', row('<table:table-cell table:number-columns-repeated="1000000" office:value-type="string" office:string-value="x"/>')), 0, { ...DEFAULT_LIMITS, maxCols: 10 });
    expect(data.rows[0]).toHaveLength(10);
    expect(data.truncated).toBe('cols');
  });
  it('lists several sheets, marks hidden ones (by style) and reads the chosen one', async () => {
    const styles = '<style:style style:name="ta2" style:family="table"><style:table-properties table:display="false"/></style:style><style:style style:name="ta1" style:family="table"><style:table-properties table:display="true"/></style:style>';
    const body = table('First', row(str('one')), 'table:style-name="ta1"') + table('Second', row(str('two')), 'table:style-name="ta2"') + table('Third', row(str('three')));
    const { wb, data } = await read(body, 0, DEFAULT_LIMITS, styles);
    expect(wb.sheets).toEqual([{ index: 0, name: 'First', hidden: false }, { index: 1, name: 'Second', hidden: true }, { index: 2, name: 'Third', hidden: false }]);
    expect(data.rows).toEqual([['one']]);
    expect((await wb.readSheet(1)).rows).toEqual([['two']]);
    expect((await wb.readSheet(2)).rows).toEqual([['three']]);
  });
  it('keeps the top left value of merged cells and reads rows inside groups and headers', async () => {
    const { data } = await read(table('S', '<table:table-header-rows>' + row(str('h1') + '<table:covered-table-cell office:value-type="string" office:string-value="hidden"/>') + '</table:table-header-rows>' + '<table:table-row-group>' + row(str('a')) + '</table:table-row-group>'));
    expect(data.rows).toEqual([['h1'], ['a']]);
  });
  it('refuses other OpenDocument files, encrypted files, and DOCTYPE', async () => {
    const odt = { ...odsFiles({ body: '' }), mimetype: 'application/vnd.oasis.opendocument.text' };
    await expect(openWorkbook(await zipOf(odt))).rejects.toMatchObject({ message: ERR.notSheet });
    const enc = { ...odsFiles({ body: table('S', '') }), 'META-INF/manifest.xml': '<manifest><file-entry><encryption-data/></file-entry></manifest>' };
    await expect(openWorkbook(await zipOf(enc))).rejects.toMatchObject({ message: ERR.encrypted });
    const evil = odsFiles({ body: table('S', '') });
    evil['content.xml'] = '<!DOCTYPE x [<!ENTITY a "b">]>' + evil['content.xml'];
    await expect(openWorkbook(await zipOf(evil))).rejects.toBeInstanceOf(SheetError);
    await expect(openWorkbook(await zipOf(odsFiles({ body: '' })))).rejects.toMatchObject({ message: ERR.noSheet });
  });
  it('converts durations', () => {
    expect(odfTime('PT01H30M00S')).toBe('01:30:00');
    expect(odfTime('PT12H00M00.50S')).toBe('12:00:00.5');
    expect(odfTime('P1DT01H')).toBe('25:00:00');
    expect(odfTime('nonsense')).toBe('nonsense');
  });
});
