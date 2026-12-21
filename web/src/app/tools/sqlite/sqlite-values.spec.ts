import { toCsv, toJson } from './sqlite-export';
import { LIMITS } from './sqlite-model';
import { blobPreview, cellText, coerceEdit, editText, isEditable, toCell, toExport, toHex } from './sqlite-values';

describe('values', () => {
  it('shows a blob as a hex preview with its size', () => {
    const big = new Uint8Array(100).map((_, i) => i);
    const c = toCell(big);
    expect(c).toEqual({ t: 'blob', size: 100, hex: toHex(big, LIMITS.blobPreviewBytes) });
    expect(typeof c === 'object' && c !== null && 'hex' in c && c.hex.length).toBe(64);
    expect(cellText(c)).toMatch(/^00 01 02 .* 1f …$/);
    expect(blobPreview('00ff', 2)).toBe('00 ff');
    expect(blobPreview('', 0)).toBe('');
  });

  it('cuts huge text but keeps its length', () => {
    const c = toCell('x'.repeat(LIMITS.maxCellChars + 5));
    expect(c).toEqual({ t: 'long', head: 'x'.repeat(LIMITS.maxCellChars), length: LIMITS.maxCellChars + 5 });
    expect(toCell('short')).toBe('short');
  });

  it('handles null, numbers and big integers', () => {
    expect(toCell(null)).toBeNull();
    expect(toCell(3.5)).toBe(3.5);
    expect(toCell(NaN)).toBe('NaN');
    expect(toCell(9007199254740993n)).toEqual({ t: 'big', v: '9007199254740993' });
    expect(cellText(null)).toBe('NULL');
  });

  it('knows what can be edited as text', () => {
    expect(isEditable('a')).toBe(true);
    expect(isEditable(null)).toBe(true);
    expect(isEditable(toCell(new Uint8Array(2)))).toBe(false);
    expect(isEditable(toCell('y'.repeat(20000)))).toBe(false);
    expect(editText(null)).toBe('');
    expect(editText(5)).toBe('5');
  });

  it('keeps full text and bytes for export', () => {
    expect(toExport('y'.repeat(20000))).toHaveLength(20000);
    expect(toExport(new Uint8Array([1, 255]))).toEqual({ hex: '01ff' });
    expect(toExport(undefined)).toBeNull();
  });
});

describe('export', () => {
  const grid = { columns: ['id', 'note', 'data'], rows: [[1, 'a,b', { hex: '00ff' }], [2, 'say "hi"\nnow', null], [9007199254740993n, '=SUM(A1)', 'x']] as never };

  it('writes CSV with quoting, CRLF, empty NULL and hex blobs', () => {
    expect(toCsv(grid)).toBe('id,note,data\r\n1,"a,b",00ff\r\n2,"say ""hi""\nnow",\r\n9007199254740993,=SUM(A1),x\r\n');
  });

  it('can neutralise formulas', () => {
    expect(toCsv(grid, true)).toContain("'=SUM(A1)");
  });

  it('writes JSON objects, big integers as strings and blobs as hex', () => {
    const rows = JSON.parse(toJson(grid));
    expect(rows[0]).toEqual({ id: 1, note: 'a,b', data: '00ff' });
    expect(rows[1].data).toBeNull();
    expect(rows[2].id).toBe('9007199254740993');
  });

  it('keeps duplicate column names apart', () => {
    const rows = JSON.parse(toJson({ columns: ['a', 'a', '__proto__'], rows: [[1, 2, 3]] }));
    expect(rows[0]).toEqual({ a: 1, a_2: 2, ['__proto__']: 3 } as never);
    expect(Object.getPrototypeOf(rows[0])).toBe(Object.prototype);
  });
});

describe('coerceEdit', () => {
  it('keeps a number a number when the text reads back as it', () => {
    expect(coerceEdit(5, '7')).toBe(7);
    expect(coerceEdit(1.5, '2.25')).toBe(2.25);
    expect(coerceEdit(5, '7 ')).toBe(7);
  });
  it('binds text when it does not round-trip', () => {
    expect(coerceEdit(5, '007')).toBe('007');
    expect(coerceEdit(5, '')).toBe('');
    expect(coerceEdit(5, 'abc')).toBe('abc');
    expect(coerceEdit('x', '7')).toBe('7');
    expect(coerceEdit(null, '7')).toBe('7');
  });
  it('keeps 64-bit integers exact', () => {
    expect(coerceEdit({ t: 'big', v: '9223372036854775807' }, '9223372036854775806')).toBe(9223372036854775806n);
    expect(coerceEdit({ t: 'big', v: '1' }, '9223372036854775808')).toBe('9223372036854775808');
  });
});
