/**
 * "What does this text look like?": cheap, local guesses used to offer the best tool first.
 * Pure and bounded: only a capped prefix is inspected, every pattern is anchored and has no nested or overlapping
 * quantifiers (so none can backtrack badly), and nothing here ever leaves the device or is stored.
 */

export type DetectKind = 'json' | 'jwt' | 'base64' | 'urlencoded' | 'timestamp' | 'color' | 'uuid' | 'cron' | 'regex' | 'csv' | 'xml' | 'units';

/** How much of the text is looked at (characters). Longer text is judged by its start. */
export const SCAN_LIMIT = 20_000;
/** Whole-text checks of short things (a colour, a UUID, a timestamp...) give up above this length. */
const SHORT = 300;
/** JSON up to this size is parsed in full; above it only the first and last characters are checked. */
const JSON_PARSE_LIMIT = 200_000;

const JWT = /^eyJ[A-Za-z0-9_-]{3,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const FN_COLOR = /^(?:rgb|hsl)a?\(\s*(-?\d+(?:\.\d+)?%?)(?:\s*,\s*|\s+)(-?\d+(?:\.\d+)?%?)(?:\s*,\s*|\s+)(-?\d+(?:\.\d+)?%?)\s*(?:[,/]\s*\d+(?:\.\d+)?%?\s*)?\)$/i;
const UNIT = /^[-+]?\d+(?:[.,]\d+)?\s?(?:mm|cm|m|km|in|ft|yd|mi|mg|g|kg|lb|lbs|oz|ml|l|gal|mph|km\/h|kmh|kb|mb|gb|tb|kib|mib|gib|b|min|h|hr|kpa|pa|psi|bar|atm|kwh|kcal|cal|kw|hp|°\s?[cf])$/i;
const NAMES = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|sun|mon|tue|wed|thu|fri|sat)$/i;
const CRON_NUM = /^(?:\*|\?|\d{1,2})(?:[/,-](?:\*|\d{1,2}))*$/;
const CRON_NAME = /^[A-Za-z]{3}(?:[,-][A-Za-z]{3})*$/;
const CRON_MAX = [59, 23, 31, 12, 7];
const URL_SAFE = /^[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/;
const B64 = /^[A-Za-z0-9+/\-_\s]*={0,2}$/;
const REGEX_META = /[\\[({|^$+*?]/;

function isTimestamp(t: string): boolean {
  if (!/^\d{10}(?:\d{3})?$/.test(t)) return false;
  const secs = t.length === 10 ? Number(t) : Number(t) / 1000;
  return secs >= 946_684_800 && secs <= 2_524_608_000; // 2000 to 2050
}

function isColor(t: string): boolean {
  if (HEX_COLOR.test(t)) return true;
  const m = FN_COLOR.exec(t);
  if (!m) return false;
  const hsl = t.charAt(0).toLowerCase() === 'h';
  return [m[1], m[2], m[3]].every((v, i) => {
    const n = parseFloat(v);
    if (n < 0) return false;
    if (v.endsWith('%')) return n <= 100;
    return hsl ? (i === 0 ? n <= 360 : false) : n <= 255;
  });
}

function isCron(t: string): boolean {
  if (/^@(?:yearly|annually|monthly|weekly|daily|midnight|hourly|reboot)$/i.test(t)) return true;
  const f = t.split(/\s+/);
  if (f.length !== 5 && f.length !== 6) return false;
  const base = f.length === 6 ? f.slice(1) : f;
  let special = false;
  for (let i = 0; i < base.length; i++) {
    const x = base[i];
    if (/[*?/]/.test(x)) special = true;
    if (CRON_NUM.test(x)) {
      if ((x.match(/\d+/g) ?? []).some((n) => Number(n) > CRON_MAX[i])) return false;
    } else if (i >= 3 && CRON_NAME.test(x) && x.split(/[,-]/).every((n) => NAMES.test(n))) {
      special = true;
    } else return false;
  }
  return special && (f.length === 5 || CRON_NUM.test(f[0]));
}

/** A `/pattern/flags` literal, or a pattern that is anchored with ^ and $, that the engine accepts. Compiling does not run it. */
export function splitRegex(t: string): { pattern: string; flags: string } | null {
  if (t.length > SHORT || t.length < 3) return null;
  const lit = /^\/(.+)\/([dgimsuvy]{0,8})$/.exec(t);
  let pattern: string, flags: string;
  if (lit) {
    pattern = lit[1]; flags = lit[2];
    // Inside a literal every slash must be escaped; "/usr/bin/" is a path.
    if (/(?:^|[^\\])\//.test(pattern.replace(/\[(?:[^\]\\]|\\.)*\]/g, '')) || !REGEX_META.test(pattern)) return null;
  } else if (t.startsWith('^') && t.endsWith('$') && t.length >= 4 && !/\s/.test(t)) {
    pattern = t; flags = '';
  } else return null;
  try { new RegExp(pattern, flags); } catch { return null; }
  return { pattern, flags };
}

function isUrlEncoded(t: string): boolean {
  return URL_SAFE.test(t) && /%[0-9A-Fa-f]{2}/.test(t) && !/%(?![0-9A-Fa-f]{2})/.test(t);
}

function isXml(t: string, head: string): boolean {
  if (!head.startsWith('<') || !t.endsWith('>') || t.length < 4) return false;
  if (/^<(?:!doctype\s+html|html[\s>])/i.test(head)) return false;
  const m = /^<(?:\?xml\b|!--|([A-Za-z_][\w:.-]*))/.exec(head);
  if (!m) return false;
  return m[1] === undefined || /<\/[A-Za-z_]/.test(head) || /\/>/.test(head);
}

function isCsv(head: string, truncated: boolean): boolean {
  const lines = head.split(/\r?\n/).filter((l) => l.trim() !== '');
  // A cut-off last line cannot be judged.
  if (truncated) lines.pop();
  const rows = lines.slice(0, 20);
  if (rows.length < 2) return false;
  for (const d of [',', ';', '\t', '|']) {
    const counts = rows.map((l) => countOutsideQuotes(l, d));
    if (counts[0] < 1 || counts.some((c) => c !== counts[0])) continue;
    if (d !== ',' || counts[0] >= 2) return true;
    // Two columns with commas is also what a few short sentences look like.
    if (rows.length >= 3 && !rows.some((l) => /[.!?]\s*$/.test(l))) return true;
  }
  return false;
}

function countOutsideQuotes(line: string, d: string): number {
  let n = 0, q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line.charAt(i);
    if (c === '"') q = !q;
    else if (c === d && !q) n++;
  }
  return n;
}

/** The first bytes of what Base64 would decode to are readable text (UTF-8, no control characters). Reads at most 64 characters. */
function decodesToText(body: string): boolean {
  const chunk = body.slice(0, 64).replace(/-/g, '+').replace(/_/g, '/');
  const usable = chunk.slice(0, chunk.length - (chunk.length % 4));
  try {
    const bin = atob(usable);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const s = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true });
    return s.length > 0 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(s);
  } catch { return false; }
}

const SIGNATURE = /^(?:iVBORw0KGgo|\/9j\/|R0lGOD|JVBERi|UEsDB|H4sI|AAABAA|Qk[0-9A-Za-z]{2})/;

function isBase64(head: string, truncated: boolean): boolean {
  if (!B64.test(head)) return false;
  const body = head.replace(/\s+/g, '');
  const len = body.replace(/=+$/, '').length;
  if (len < 12) return false;
  if (!truncated && (body.length % 4 === 1 || (body.includes('=') && body.length % 4 !== 0))) return false;
  // Plain words and identifiers use the same letters, so the bytes have to look like something.
  return decodesToText(body) || SIGNATURE.test(body) || (/[=+/]/.test(body) && !/[-_]/.test(body) && /[A-Z]/.test(body) && /[a-z]/.test(body) && /\d/.test(body));
}

function isJson(text: string, head: string): boolean {
  if (!/^[[{]/.test(head)) return false;
  const close = head.charAt(0) === '[' ? ']' : '}';
  if (text.length > JSON_PARSE_LIMIT) {
    // Too big to parse for a hint: the start has to look like JSON and the end has to close it.
    return /^[[{]\s*(?:["\]}[{\-\d]|true|false|null)/.test(head.slice(0, 64)) && text.slice(-64).trimEnd().endsWith(close);
  }
  try { JSON.parse(text); return true; } catch { return false; }
}

/** What the text looks like, or null. The order matters: the most specific shapes first. */
export function detect(text: string): DetectKind | null {
  const truncated = text.length > SCAN_LIMIT;
  const head = (truncated ? text.slice(0, SCAN_LIMIT) : text).trim();
  if (!head) return null;
  if (!truncated) {
    if (head.length < 8192 && JWT.test(head)) return 'jwt';
    if (head.length <= SHORT) {
      if (UUID.test(head)) return 'uuid';
      if (isColor(head)) return 'color';
      if (isTimestamp(head)) return 'timestamp';
      if (UNIT.test(head)) return 'units';
      if (isCron(head)) return 'cron';
      if (splitRegex(head)) return 'regex';
    }
  }
  if (isJson(text, head)) return 'json';
  if (isUrlEncoded(head)) return 'urlencoded';
  if (isXml(truncated ? text.slice(-64).trimEnd() : head, head)) return 'xml';
  if (isCsv(head, truncated)) return 'csv';
  if (isBase64(head, truncated)) return 'base64';
  return null;
}
