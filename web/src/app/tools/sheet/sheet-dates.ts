/** Dates in spreadsheets. Pure: no Angular, no DOM. */

const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/** A number as spreadsheets store it (decimal or scientific), else null. Unlike `Number()` it refuses '0x1A', '0b11', 'Infinity', '' and ' '. */
export function parseDecimal(s: string): number | null {
  const t = s.trim();
  if (!DECIMAL.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export type DateKind = 'date' | 'datetime' | 'time' | 'elapsed';

/** Built-in number format ids that Excel shows as dates or times (14-22, the CJK ones 27-36 and 50-58, and 45-47). */
const BUILTIN_DATE_IDS: ReadonlySet<number> = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
const BUILTIN_TIME_ONLY: ReadonlySet<number> = new Set([18, 19, 20, 21, 45, 46, 47]);

/** What a built-in format id shows, or null when it is a plain number format. */
export function builtinDateKind(id: number): DateKind | null {
  if (!BUILTIN_DATE_IDS.has(id)) return null;
  if (id === 22) return 'datetime';
  if (id === 46) return 'elapsed';
  return BUILTIN_TIME_ONLY.has(id) ? 'time' : 'date';
}

/** Classifies a custom format code (`yyyy-mm-dd`, `[h]:mm:ss`, `0.00`...). Quoted text, escapes, colours and conditions are ignored. */
export function formatKind(code: string): DateKind | null {
  // Only the first section decides; quoted literals, escaped characters and skipped characters are removed first.
  let s = code.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/[_*]./g, '');
  const elapsed = /\[(h+|m+|s+)\]/i.test(s);
  s = s.replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '');
  const first = s.split(';')[0].toLowerCase();
  if (first === 'general' || first === '') return null;
  const body = first.replace(/\[|\]/g, '');
  const hasTime = elapsed || /h|s|am\/pm|a\/p/.test(body);
  const hasDate = /d|y/.test(body) || (/m/.test(body) && !hasTime);
  if (!hasTime && !hasDate) return null;
  if (hasDate && hasTime) return 'datetime';
  if (hasDate) return 'date';
  return elapsed ? 'elapsed' : 'time';
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const MAX_DAY_1900 = 2958465; // 9999-12-31

/**
 * Turns an Excel serial number into ISO text, or null when the number is not a valid date (negative, beyond year 9999).
 * 1900 system: day 1 is 1900-01-01 and day 60 is the non-existent 1900-02-29 (the Lotus 1-2-3 leap year bug Excel kept);
 * day 0 is shown as 1900-01-00 as Excel does. 1904 system: day 0 is 1904-01-01.
 */
export function serialToIso(serial: number, kind: DateKind, date1904 = false): string | null {
  if (!Number.isFinite(serial) || serial < 0) return null;
  let day = Math.floor(serial);
  let ms = Math.round((serial - day) * 86_400_000);
  if (ms >= 86_400_000) { day += 1; ms -= 86_400_000; }
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const sec = Math.floor((ms % 60_000) / 1000);
  const milli = ms % 1000;
  const frac = milli ? `.${pad(milli, 3)}` : '';
  if (kind === 'elapsed') return `${pad(day * 24 + h)}:${pad(m)}:${pad(sec)}${frac}`;
  const time = `${pad(h)}:${pad(m)}:${pad(sec)}${frac}`;
  if (kind === 'time') return time;
  let date: string;
  if (!date1904 && day === 0) date = '1900-01-00';
  else if (!date1904 && day === 60) date = '1900-02-29';
  else {
    if (!date1904 && day > MAX_DAY_1900) return null;
    if (day > MAX_DAY_1900) return null; // also bounds the 1904 system, and keeps Date (limited to about 8.64e15 ms) from giving NaN
    const base = date1904 ? Date.UTC(1904, 0, 1) : day < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
    const d = new Date(base + day * 86_400_000);
    const y = d.getUTCFullYear();
    if (Number.isNaN(y) || y > 9999) return null;
    date = `${pad(y, 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  return kind === 'date' ? date : `${date}T${time}`;
}

/** ODF `office:time-value` (`PT01H30M00S`, hours may pass 24) to `HH:MM:SS`. */
export function odfTime(v: string): string {
  const m = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)(\.\d+)?S)?$/.exec(v);
  if (!m) return v;
  const hours = Number(m[1] ?? 0) * 24 + Number(m[2] ?? 0);
  return `${pad(hours)}:${pad(Number(m[3] ?? 0))}:${pad(Number(m[4] ?? 0))}${m[5] ? m[5].replace(/0+$/, '').replace(/\.$/, '') : ''}`;
}
