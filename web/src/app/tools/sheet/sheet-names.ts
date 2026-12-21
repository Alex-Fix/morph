/** Download names for the spreadsheet tool. Pure. */

const UNSAFE = /[\\/:*?"<>|\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g;

/** `report.xlsx` + `Q1` + `csv` becomes `report - Q1.csv` (the sheet name only when asked for). Never a path, never longer than 120 characters. */
export function exportName(fileName: string, sheetName: string | null, ext: string): string {
  const stem = fileName.replace(/\.(xlsx|xlsm|ods|csv|tsv|txt)$/i, '');
  const clean = (s: string) => s.replace(UNSAFE, '_').replace(/^\.+/, '').trim();
  const base = [clean(stem), sheetName === null ? '' : clean(sheetName)].filter(Boolean).join(' - ');
  const cut = Array.from(base || 'spreadsheet').slice(0, 100).join('').replace(/[. ]+$/, '') || 'spreadsheet';
  return `${/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(cut) ? `_${cut}` : cut}.${ext}`;
}
