import { BOM, CsvOptions, JsonOptions, Preview, toCsv, toJson, toPreview } from './sheet-export';
import { DEFAULT_LIMITS, ERR, SheetData, SheetError, SheetMeta, Truncation } from './sheet-model';
import { Delimiter, detectDelimiter, parseCsv } from './sheet-csv';
import { openWorkbook, Workbook, WorkbookKind } from './sheet-read';
import { buildXlsx, XlsxOptions } from './xlsx-write';

/** Work for the worker. Files are passed as Blobs (not copied) and read inside the worker. Nothing here carries content to the network. */
export type SheetFormat = { kind: 'csv'; options: CsvOptions } | { kind: 'json'; options: JsonOptions };

export type SheetJob =
  | { op: 'open'; file: Blob; name: string }
  | { op: 'view'; file: Blob; name: string; sheet: number }
  | { op: 'export'; file: Blob; name: string; sheet: number; format: SheetFormat }
  | { op: 'release' }
  | { op: 'toXlsx'; text: string; delimiter: Delimiter | 'auto'; options: XlsxOptions };

export interface SheetView { preview: Preview; truncated: Truncation | null }

export type SheetResult =
  | ({ op: 'opened'; kind: WorkbookKind; sheets: SheetMeta[]; active: number } & SheetView)
  | ({ op: 'view' } & SheetView)
  | { op: 'export'; blob: Blob; size: number; rows: number; /** The first part of the text, for the page. */ head: string; /** All of it when small enough to copy, else null. */ text: string | null }
  | { op: 'released' }
  | { op: 'xlsx'; blob: Blob; rows: number; cols: number; delimiter: Delimiter };

export const HEAD_CHARS = 20_000;
export const COPY_CHARS = 2_000_000;

/** The workbook opened last (and its last sheet), kept so changing the options does not parse the file again. Dropped on `release`. */
let cache: { name: string; size: number; wb: Workbook; sheet: { index: number; data: SheetData } | null } | null = null;

async function workbook(file: Blob, name: string, fresh: boolean): Promise<NonNullable<typeof cache>> {
  if (!fresh && cache && cache.name === name && cache.size === file.size) return cache;
  cache = null;
  if (file.size > DEFAULT_LIMITS.maxInput) throw new SheetError(ERR.tooBig, 'too_big');
  const wb = await openWorkbook(new Uint8Array(await file.arrayBuffer()));
  return (cache = { name, size: file.size, wb, sheet: null });
}

async function sheetOf(c: NonNullable<typeof cache>, index: number): Promise<SheetData> {
  if (c.sheet?.index === index) return c.sheet.data;
  const data = await c.wb.readSheet(index);
  c.sheet = { index, data };
  return data;
}

export async function runSheetJob(job: SheetJob): Promise<SheetResult> {
  switch (job.op) {
    case 'release':
      cache = null;
      return { op: 'released' };
    case 'open': {
      const c = await workbook(job.file, job.name, true);
      const first = c.wb.sheets.find((s) => !s.hidden) ?? c.wb.sheets[0];
      const data = await sheetOf(c, first.index);
      return { op: 'opened', kind: c.wb.kind, sheets: c.wb.sheets, active: first.index, preview: toPreview(data), truncated: data.truncated };
    }
    case 'view': {
      const data = await sheetOf(await workbook(job.file, job.name, false), job.sheet);
      return { op: 'view', preview: toPreview(data), truncated: data.truncated };
    }
    case 'export': {
      const data = await sheetOf(await workbook(job.file, job.name, false), job.sheet);
      const f = job.format;
      const text = f.kind === 'csv' ? toCsv(data, f.options) : toJson(data, f.options);
      const parts = f.kind === 'csv' && f.options.bom ? [BOM, text] : [text];
      const blob = new Blob(parts, { type: f.kind === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8' });
      return { op: 'export', blob, size: blob.size, rows: data.rows.length, head: text.slice(0, HEAD_CHARS), text: text.length <= COPY_CHARS ? text : null };
    }
    case 'toXlsx': {
      if (job.text.trim() === '') throw new SheetError(ERR.csvEmpty, 'empty');
      const delimiter = job.delimiter === 'auto' ? detectDelimiter(job.text) : job.delimiter;
      const rows = parseCsv(job.text, delimiter);
      const blob = buildXlsx(rows, job.options);
      return { op: 'xlsx', blob, rows: rows.length, cols: rows.reduce((n, r) => Math.max(n, r.length), 0), delimiter };
    }
  }
}
