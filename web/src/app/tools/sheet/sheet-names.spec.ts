import { describe, expect, it } from 'vitest';
import { exportName } from './sheet-names';

describe('exportName', () => {
  it('builds a safe name', () => {
    expect(exportName('report.xlsx', null, 'csv')).toBe('report.csv');
    expect(exportName('report.ods', 'Q1/Q2', 'json')).toBe('report - Q1_Q2.json');
    expect(exportName('..\\evil.xlsx', '', 'csv')).toBe('_evil.csv');
    expect(exportName('.xlsx', null, 'csv')).toBe('spreadsheet.csv');
    expect(exportName('nul.xlsx', null, 'csv')).toBe('_nul.csv');
    expect(exportName('data.csv', null, 'xlsx')).toBe('data.xlsx');
    expect(exportName('a'.repeat(300) + '.xlsx', null, 'csv')).toHaveLength(104);
  });
});
