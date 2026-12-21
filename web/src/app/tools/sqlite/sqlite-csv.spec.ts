import { columnNames, detectDelimiter, inferTypes, parseCsvRows, prepareCsv, tableNameFromFile } from './sqlite-csv';
import { SqliteError } from './sqlite-model';

describe('csv import helpers', () => {
  it('parses quotes, doubled quotes, CRLF and a byte order mark', () => {
    const rows = parseCsvRows('﻿a,b\r\n"x,1","he said ""hi"""\r\n\r\n"multi\nline",z', ',');
    expect(rows).toEqual([['a', 'b'], ['x,1', 'he said "hi"'], ['multi\nline', 'z']]);
  });

  it('detects the delimiter', () => {
    expect(detectDelimiter('a;b;c\n1;2;3')).toBe(';');
    expect(detectDelimiter('a\tb\n1\t2')).toBe('\t');
    expect(detectDelimiter('"a,b";c\n1;2')).toBe(';');
    expect(detectDelimiter('single')).toBe(',');
  });

  it('makes unique, non-empty column names', () => {
    expect(columnNames(['a', 'A', '', ' b ', 'a'])).toEqual(['a', 'A_2', 'column_3', 'b', 'a_3']);
  });

  it('infers INTEGER, REAL and TEXT', () => {
    const rows = [['1', '1.5', '007', 'x', ''], ['-2', '2', '8', '1', ''], ['', '1e3', '9', '2', '']];
    expect(inferTypes(rows, 5)).toEqual(['INTEGER', 'REAL', 'TEXT', 'TEXT', 'TEXT']);
    expect(inferTypes([['12345678901234567890']], 1)).toEqual(['TEXT']); // a double would round it
    expect(inferTypes([['1234567890123456'], ['1.5']], 1)).toEqual(['TEXT']);
    expect(inferTypes([['123456789012345'], ['1.5']], 1)).toEqual(['REAL']);
    expect(inferTypes([['-0']], 1)).toEqual(['TEXT']);
    expect(inferTypes([['  '], ['4']], 1)).toEqual(['INTEGER']);
  });

  it('prepares a table: header, padding and cutting', () => {
    const p = prepareCsv('id,name\n1,Ann\n2\n3,Bob,extra', true);
    expect(p.names).toEqual(['id', 'name']);
    expect(p.types).toEqual(['INTEGER', 'TEXT']);
    expect(p.rows).toEqual([['1', 'Ann'], ['2', ''], ['3', 'Bob']]);
    const q = prepareCsv('1,2\n3,4', false);
    expect(q.names).toEqual(['column_1', 'column_2']);
    expect(q.rows).toHaveLength(2);
  });

  it('refuses empty input and too many rows', () => {
    expect(() => prepareCsv('', true)).toThrowError(SqliteError);
    expect(() => parseCsvRows('a\nb\nc\nd', ',', 2)).toThrowError(/1,000,000/);
  });

  it('names a table from a file name', () => {
    expect(tableNameFromFile('My Data (1).csv')).toBe('My_Data_1');
    expect(tableNameFromFile('.csv')).toBe('imported');
    expect(tableNameFromFile('übersicht.tsv')).toBe('übersicht');
  });
});
