import { ExportValue } from './sqlite-values';

export interface ExportGrid { columns: readonly string[]; rows: readonly (readonly ExportValue[])[] }

function csvField(v: ExportValue, protect: boolean): string {
  if (v === null) return '';
  let s = typeof v === 'object' ? v.hex : String(v);
  if (protect && typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV with CRLF line ends (RFC 4180). NULL is an empty field and a blob is its hex. With `protect`, text that starts like a formula gets a leading apostrophe. */
export function toCsv(grid: ExportGrid, protect = false): string {
  const lines = [grid.columns.map((c) => csvField(c, protect)).join(',')];
  for (const r of grid.rows) lines.push(r.map((v) => csvField(v, protect)).join(','));
  return lines.join('\r\n') + '\r\n';
}

function jsonValue(v: ExportValue): unknown {
  if (v === null || typeof v === 'string') return v;
  if (typeof v === 'number') return v;
  if (typeof v === 'bigint') return v >= -9007199254740991n && v <= 9007199254740991n ? Number(v) : v.toString();
  return v.hex; // a blob as a hex string
}

/** A JSON list of objects. Duplicate column names get a numeric suffix so no value is lost. Big integers become strings, blobs hex strings. */
export function toJson(grid: ExportGrid): string {
  const seen = new Map<string, number>();
  const keys = grid.columns.map((c) => {
    const n = (seen.get(c) ?? 0) + 1;
    seen.set(c, n);
    return n === 1 ? c : `${c}_${n}`;
  });
  const rows = grid.rows.map((r) => {
    const o: Record<string, unknown> = {};
    keys.forEach((k, i) => Object.defineProperty(o, k, { value: jsonValue(r[i] ?? null), enumerable: true, writable: true, configurable: true }));
    return o;
  });
  return JSON.stringify(rows, null, 2) + '\n';
}
