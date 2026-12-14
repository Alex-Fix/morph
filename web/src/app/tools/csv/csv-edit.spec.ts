import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv-parse';
import * as E from './csv-edit';

const t = (): E.Table => ({ headers: ['name', 'city'], rows: [['Ann', 'Oslo'], ['Bob', 'Rome'], ['Cy', '']] });
const opts: E.ExportOptions = { format: 'csv', delimiter: ',', newline: '\n' };

describe('csv edits', () => {
  it('sets a cell without touching the original table or other rows', () => {
    const a = t();
    const b = E.setCell(a, 1, 1, 'Paris');
    expect(b.rows[1][1]).toBe('Paris');
    expect(a.rows[1][1]).toBe('Rome');
    expect(b.rows[0]).toBe(a.rows[0]);
    expect(E.setCell(a, 9, 0, 'x')).toBe(a);
    expect(E.setCell(a, 0, 0, 'Ann')).toBe(a);
  });
  it('inserts, duplicates and deletes rows', () => {
    expect(E.insertRow(t(), 1).rows[1]).toEqual(['', '']);
    expect(E.insertRow(t(), 99).rows.length).toBe(4);
    expect(E.duplicateRow(t(), 0).rows.slice(0, 2)).toEqual([['Ann', 'Oslo'], ['Ann', 'Oslo']]);
    expect(E.deleteRow(t(), 1).rows.map((r) => r[0])).toEqual(['Ann', 'Cy']);
  });
  it('inserts, renames, moves and deletes columns, but keeps at least one', () => {
    const c = E.insertColumn(t(), 1, 'age');
    expect(c.headers).toEqual(['name', 'age', 'city']);
    expect(c.rows[0]).toEqual(['Ann', '', 'Oslo']);
    expect(E.renameColumn(t(), 0, 'who').headers[0]).toBe('who');
    const m = E.moveColumn(t(), 0, 1);
    expect(m.headers).toEqual(['city', 'name']);
    expect(m.rows[0]).toEqual(['Oslo', 'Ann']);
    expect(E.deleteColumn(t(), 0).headers).toEqual(['city']);
    const one = E.deleteColumn(t(), 0);
    expect(E.deleteColumn(one, 0)).toBe(one);
  });
  it('cleans a column and reports how many cells changed', () => {
    const base: E.Table = { headers: ['a'], rows: [['  x   y '], ['ok'], ['']] };
    expect(E.trimColumn(base, 0)).toMatchObject({ changed: 1 });
    expect(E.trimColumn(base, 0).table.rows[0][0]).toBe('x y');
    expect(E.trimColumn({ headers: ['a'], rows: [['Multi\nLine']] }, 0).changed).toBe(0);
    expect(E.caseColumn({ headers: ['a'], rows: [['Quote "q" here']] }, 0, 'title').table.rows[0][0]).toBe('Quote "Q" Here');
    expect(E.caseColumn({ headers: ['a'], rows: [['hello wORLD-foo']] }, 0, 'title').table.rows[0][0]).toBe('Hello World-Foo');
    expect(E.caseColumn(base, 0, 'upper').table.rows[1][0]).toBe('OK');
    expect(E.fillEmpty(base, 0, 'n/a').table.rows[2][0]).toBe('n/a');
    expect(E.trimColumn(t(), 0).table).toEqual(t());
  });
  it('removes duplicate rows', () => {
    const d: E.Table = { headers: ['a'], rows: [['1'], ['2'], ['1']] };
    expect(E.removeDuplicateRows(d)).toMatchObject({ removed: 1 });
    expect(E.removeDuplicateRows(t()).removed).toBe(0);
  });
  it('finds and replaces plain text safely, case-insensitive by default', () => {
    expect(E.countMatches(t(), 'o', { regex: false, matchCase: false })).toBe(3);
    expect(E.countMatches(t(), 'OSLO', { regex: false, matchCase: true })).toBe(0);
    const r = E.replaceAll(t(), 'o', '$&!', { regex: false, matchCase: false });
    expect(r.table.rows[1][1]).toBe('R$&!me');
    expect(E.replaceAll(t(), '.', 'x', { regex: false, matchCase: false }).cells).toBe(0);
  });
  it('replaces with regex and capture groups, and reports bad patterns', () => {
    const r = E.replaceAll(t(), '^(\\w)(\\w+)$', '$2$1', { regex: true, matchCase: true });
    expect(r.table.rows[0][0]).toBe('nnA');
    expect(() => E.countMatches(t(), '(', { regex: true, matchCase: false })).toThrow(E.FindError);
    expect(() => E.countMatches(t(), '', { regex: false, matchCase: false })).toThrow(/find/);
  });
  it('does not change the header when replacing', () => {
    expect(E.replaceAll(t(), 'name', 'x', { regex: false, matchCase: false }).table.headers).toEqual(['name', 'city']);
  });
  it('pads short rows and widens the header for long rows instead of cutting data', () => {
    const n = E.normalize({ headers: ['a', 'b', 'c'], rows: [['1'], ['1', '2', '3', '4']] });
    expect(n.headers).toEqual(['a', 'b', 'c', 'Column 4']);
    expect(n.rows).toEqual([['1', '', '', ''], ['1', '2', '3', '4']]);
  });
  it('accepts patterns that only work without unicode mode', () => {
    expect(E.countMatches(t(), 'a\\-b', { regex: true, matchCase: false })).toBe(0);
  });
});

describe('csv export', () => {
  it('quotes only where needed and round-trips through the parser', () => {
    const data: E.Table = { headers: ['a', 'b'], rows: [['x,y', 'say "hi"'], ['line\nbreak', ' pad '], ['', 'plain']] };
    const text = E.serialize(data, opts);
    expect(text).toContain('"x,y","say ""hi"""');
    expect(text).toContain('plain');
    const back = parseCsv({ text });
    expect(back.headers).toEqual(data.headers);
    expect(back.rows).toEqual(data.rows);
  });
  it('writes TSV, other delimiters and CRLF', () => {
    const data = t();
    expect(E.serialize(data, { ...opts, format: 'tsv' }).split('\n')[0]).toBe('name\tcity');
    expect(E.serialize(data, { ...opts, delimiter: ';', newline: '\r\n' })).toBe('name;city\r\nAnn;Oslo\r\nBob;Rome\r\nCy;\r\n');
  });
  it('writes JSON with unique non-empty keys', () => {
    const data: E.Table = { headers: ['a', 'a', ''], rows: [['1', '2', '3']] };
    expect(JSON.parse(E.serialize(data, { ...opts, format: 'json' }))).toEqual([{ a: '1', a_2: '2', column3: '3' }]);
    expect(E.uniqueKeys(['a', 'a', 'a_2'])).toEqual(['a', 'a_2', 'a_2_2']);
  });
  it('can neutralise cells a spreadsheet would run as formulas', () => {
    const f: E.Table = { headers: ['x'], rows: [['=1+1'], ['-5'], ['ok']] };
    expect(E.countFormulaCells(f)).toBe(2);
    expect(E.serialize(f, opts)).toContain('=1+1');
    expect(E.serialize(f, { ...opts, protectFormulas: true }).split('\n').slice(1, 3)).toEqual(["'=1+1", "'-5"]);
  });
});

describe('history', () => {
  it('undoes and redoes, and a new change clears redo', () => {
    const h = new E.History<number>();
    h.push(1);
    h.push(2);
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBe(1);
    expect(h.undo(1)).toBeNull();
    expect(h.redo(1)).toBe(2);
    h.push(9);
    expect(h.canRedo).toBe(false);
  });
  it('can shrink its limit', () => {
    const h = new E.History<number>(10);
    [1, 2, 3].forEach((n) => h.push(n));
    h.setLimit(1);
    expect(h.undo(4)).toBe(3);
    expect(h.undo(3)).toBeNull();
  });
  it('keeps only the newest entries', () => {
    const h = new E.History<number>(2);
    [1, 2, 3].forEach((n) => h.push(n));
    expect(h.undo(4)).toBe(3);
    expect(h.undo(3)).toBe(2);
    expect(h.undo(2)).toBeNull();
  });
});
