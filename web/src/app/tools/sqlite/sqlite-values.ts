import { Cell, LIMITS } from './sqlite-model';

export function toHex(bytes: Uint8Array, max = bytes.length): string {
  let s = '';
  const n = Math.min(bytes.length, max);
  for (let i = 0; i < n; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}

/** "00 ff 1a ..." for display, with an ellipsis when it is cut. */
export function blobPreview(hex: string, size: number): string {
  const pairs = hex.match(/../g) ?? [];
  return `${pairs.join(' ')}${size > pairs.length ? ' …' : ''}`;
}

/** A raw value from the engine as a Cell. Text is cut at the cell limit; blobs keep only a hex preview. */
export function toCell(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : String(v);
  if (typeof v === 'bigint') return { t: 'big', v: v.toString() };
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string') return v.length > LIMITS.maxCellChars ? { t: 'long', head: v.slice(0, LIMITS.maxCellChars), length: v.length } : v;
  if (v instanceof Uint8Array) return { t: 'blob', size: v.length, hex: toHex(v, LIMITS.blobPreviewBytes) };
  return String(v);
}

/** Text for a cell as shown and edited. Never HTML: the template interpolates it. */
export function cellText(c: Cell): string {
  if (c === null) return 'NULL';
  if (typeof c === 'object') return c.t === 'big' ? c.v : c.t === 'blob' ? blobPreview(c.hex, c.size) : c.head;
  return String(c);
}

/** What goes into the edit box. Null and blobs have no text. */
export function editText(c: Cell): string {
  if (c === null) return '';
  if (typeof c === 'object') return c.t === 'big' ? c.v : c.t === 'long' ? c.head : '';
  return String(c);
}

export function isEditable(c: Cell): boolean {
  return !(typeof c === 'object' && c !== null && (c.t === 'blob' || c.t === 'long'));
}

/** A raw engine value to a plain export value (full text, blobs as hex). */
export type ExportValue = null | number | string | bigint | { hex: string };
export function toExport(v: unknown): ExportValue {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string' || typeof v === 'bigint') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Uint8Array) return { hex: toHex(v) };
  return String(v);
}

/**
 * The value to bind for an edited cell. A cell that held a number (or a 64-bit integer) and whose new text reads back as exactly
 * that number is bound as a number, so a column without type affinity keeps its storage class. Anything else is bound as text.
 */
export function coerceEdit(original: Cell, text: string): string | number | bigint {
  const t = text.trim();
  if (typeof original === 'number') {
    return /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(t) && String(Number(t)) === t ? Number(t) : text;
  }
  if (typeof original === 'object' && original !== null && original.t === 'big' && /^-?\d+$/.test(t)) {
    const b = BigInt(t);
    if (b >= -(2n ** 63n) && b <= 2n ** 63n - 1n) return b;
  }
  return text;
}
