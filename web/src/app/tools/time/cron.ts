import { isZone, offsetMinutes, zonedToInstant } from './zones';

export class CronError extends Error {}

interface Field { raw: string; values: Set<number>; any: boolean }
export interface Cron { minute: Field; hour: Field; dom: Field; month: Field; dow: Field; source: string }

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const SHORTCUTS: Record<string, string> = {
  '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *',
};

function num(tok: string, names: string[] | null, offset: number, label: string): number {
  if (/^\d+$/.test(tok)) return Number(tok);
  const i = names ? names.indexOf(tok.toUpperCase()) : -1;
  if (i >= 0) return i + offset;
  throw new CronError(`"${tok}" is not a valid ${label}.`);
}

function parseField(raw: string, min: number, max: number, label: string, names: string[] | null, offset: number, dow = false): Field {
  const values = new Set<number>();
  for (const part of raw.split(',')) {
    if (part === '') throw new CronError(`The ${label} field has an empty entry.`);
    const [range, stepText, extra] = part.split('/');
    if (extra !== undefined) throw new CronError(`"${part}" has more than one "/".`);
    let step = 1;
    if (stepText !== undefined) {
      if (!/^\d+$/.test(stepText) || Number(stepText) < 1) throw new CronError(`The step in "${part}" must be a whole number of 1 or more.`);
      step = Number(stepText);
    }
    let lo: number;
    let hi: number;
    if (range === '*') {
      lo = min;
      hi = max;
    } else if (range.includes('-')) {
      const bounds = range.split('-');
      if (bounds.length !== 2 || !bounds[0] || !bounds[1]) throw new CronError(`"${part}" is not a valid range.`);
      const [a, b] = bounds;
      lo = num(a, names, offset, label);
      hi = num(b, names, offset, label);
    } else {
      lo = num(range, names, offset, label);
      hi = stepText !== undefined ? max : lo;
    }
    if (dow) {
      if (lo === 7 && hi === 7) lo = hi = 0;
      else if (hi === 7) hi = 7;
    }
    const top = dow ? 7 : max;
    if (lo < min || hi > top || lo > hi) throw new CronError(`The ${label} field accepts ${min}-${max}; "${part}" is out of range.`);
    for (let v = lo; v <= hi; v += step) values.add(dow && v === 7 ? 0 : v);
  }
  return { raw, values, any: raw.startsWith('*') };
}

export function parseCron(input: string): Cron {
  const source = input.trim();
  if (!source) throw new CronError('Enter a cron expression such as */15 9-17 * * 1-5.');
  const expr = SHORTCUTS[source.toLowerCase()] ?? source;
  const f = expr.split(/\s+/);
  if (f.length !== 5) throw new CronError(`A cron expression has 5 fields (minute hour day-of-month month day-of-week); this has ${f.length}.`);
  return {
    source,
    minute: parseField(f[0], 0, 59, 'minute', null, 0),
    hour: parseField(f[1], 0, 23, 'hour', null, 0),
    dom: parseField(f[2], 1, 31, 'day-of-month', null, 0),
    month: parseField(f[3], 1, 12, 'month', MONTHS, 1),
    dow: parseField(f[4], 0, 6, 'day-of-week', DAYS, 0, true),
  };
}

/** The next `count` times the expression fires after `from`, in local time or UTC. */
export function nextRuns(c: Cron, from: Date, count: number, utc = false): Date[] {
  const get = {
    min: (d: Date) => (utc ? d.getUTCMinutes() : d.getMinutes()),
    hour: (d: Date) => (utc ? d.getUTCHours() : d.getHours()),
    dom: (d: Date) => (utc ? d.getUTCDate() : d.getDate()),
    month: (d: Date) => (utc ? d.getUTCMonth() : d.getMonth()) + 1,
    dow: (d: Date) => (utc ? d.getUTCDay() : d.getDay()),
  };
  const out: Date[] = [];
  const t = new Date(from.getTime());
  t.setSeconds(0, 0);
  t.setTime(t.getTime() + 60_000);
  const limit = from.getTime() + 8 * 366 * 86_400_000;
  const domOk = (d: Date) => c.dom.values.has(get.dom(d));
  const dowOk = (d: Date) => c.dow.values.has(get.dow(d));
  const dayOk = (d: Date) => (!c.dom.any && !c.dow.any ? domOk(d) || dowOk(d) : domOk(d) && dowOk(d));
  while (out.length < count && t.getTime() <= limit) {
    if (!c.month.values.has(get.month(t))) {
      if (utc) t.setUTCMonth(t.getUTCMonth() + 1, 1), t.setUTCHours(0, 0, 0, 0);
      else t.setMonth(t.getMonth() + 1, 1), t.setHours(0, 0, 0, 0);
    } else if (!dayOk(t)) {
      if (utc) t.setUTCHours(24, 0, 0, 0);
      else t.setHours(24, 0, 0, 0);
    } else if (!c.hour.values.has(get.hour(t))) {
      t.setTime(t.getTime() + (60 - get.min(t)) * 60_000);
    } else if (!c.minute.values.has(get.min(t))) {
      t.setTime(t.getTime() + 60_000);
    } else {
      out.push(new Date(t.getTime()));
      t.setTime(t.getTime() + 60_000);
    }
  }
  return out;
}

/**
 * The next `count` times the expression fires after `from`, as wall-clock times in an IANA time zone.
 * Works day by day, so it stays quick for rare schedules. Times skipped by a clock change are not listed.
 */
export function nextRunsIn(c: Cron, from: Date, count: number, zone: string): Date[] {
  if (!isZone(zone)) throw new CronError('Unknown time zone.');
  const out: Date[] = [];
  const startMs = Math.floor(from.getTime() / 60_000) * 60_000 + 60_000;
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(from);
  const [y, m, d] = day.split('-').map(Number);
  const hours = [...c.hour.values].sort((a, b) => a - b);
  const minutes = [...c.minute.values].sort((a, b) => a - b);
  const p2 = (n: number) => String(n).padStart(2, '0');
  for (let i = 0; i < 8 * 366 && out.length < count; i++) {
    const cal = new Date(Date.UTC(y, m - 1, d + i));
    const dom = cal.getUTCDate(), dow = cal.getUTCDay(), month = cal.getUTCMonth() + 1;
    if (!c.month.values.has(month)) continue;
    const domOk = c.dom.values.has(dom), dowOk = c.dow.values.has(dow);
    if (!(!c.dom.any && !c.dow.any ? domOk || dowOk : domOk && dowOk)) continue;
    const date = `${cal.getUTCFullYear()}-${p2(month)}-${p2(dom)}`;
    // Most days have one UTC offset all day: then a wall-clock time is just the offset away. Days with a clock change are done carefully.
    const midnight = Date.UTC(cal.getUTCFullYear(), month - 1, dom);
    const offA = offsetMinutes(midnight - 15 * 3_600_000, zone), offB = offsetMinutes(midnight + 37 * 3_600_000, zone);
    for (const h of hours) for (const mi of minutes) {
      const naive = midnight + (h * 60 + mi) * 60_000;
      if (offA === offB) {
        const ms = naive - offA * 60_000;
        if (ms < startMs) continue;
        out.push(new Date(ms));
        if (out.length >= count) return out;
        continue;
      }
      if (naive + 14 * 3_600_000 < startMs) continue;
      const r = zonedToInstant(`${date}T${p2(h)}:${p2(mi)}`, zone);
      if (r.shifted || r.ms < startMs) continue;
      out.push(new Date(r.ms));
      if (out.length >= count) return out;
    }
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, '0');

function names(values: Set<number>, label: (n: number) => string): string {
  const v = [...values].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < v.length; ) {
    let j = i;
    while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++;
    parts.push(j - i >= 2 ? `${label(v[i])}–${label(v[j])}` : v.slice(i, j + 1).map(label).join(', '));
    i = j + 1;
  }
  return parts.join(', ');
}

/** A short plain-English reading of the expression. */
export function describe(c: Cron): string {
  const m = c.minute;
  const h = c.hour;
  const mStep = /^\*\/(\d+)$/.exec(m.raw);
  let time: string;
  const hv = [...h.values].sort((x, y) => x - y);
  const hourSpan = h.values.size < 24 && hv[hv.length - 1] - hv[0] + 1 === hv.length ? `${pad(hv[0])}:00–${pad(hv[hv.length - 1])}:59` : null;
  if (m.values.size === 60 && h.values.size === 24) time = 'Every minute';
  else if (m.values.size === 60 && hourSpan) time = `Every minute, ${hourSpan}`;
  else if (mStep && Number(mStep[1]) > 1 && h.values.size === 24) time = `Every ${mStep[1]} minutes`;
  else if (mStep && Number(mStep[1]) > 1 && hourSpan) time = `Every ${mStep[1]} minutes, ${hourSpan}`;
  else if (m.values.size === 1 && h.values.size === 24) time = `At minute ${[...m.values][0]} of every hour`;
  else if (m.values.size === 1 && h.values.size <= 6) {
    const mm = [...m.values][0];
    time = 'At ' + [...h.values].sort((a, b) => a - b).map((x) => `${pad(x)}:${pad(mm)}`).join(', ');
  } else {
    const hours = h.values.size === 24 ? 'every hour' : `hour ${names(h.values, String)}`;
    time = `At minute ${names(m.values, String)}, ${hours}`;
  }
  const parts: string[] = [];
  if (!c.dom.any && !c.dow.any) parts.push(`on day ${names(c.dom.values, String)} of the month or on ${names(c.dow.values, (n) => cap(DAYS[n]))}`);
  else if (!c.dom.any) parts.push(`on day ${names(c.dom.values, String)} of the month`);
  else if (!c.dow.any) parts.push(`on ${names(c.dow.values, (n) => cap(DAYS[n]))}`);
  if (c.month.values.size < 12) parts.push(`in ${names(c.month.values, (n) => cap(MONTHS[n - 1]))}`);
  return [time, parts.length ? parts.join(', ') : 'every day'].join(', ');
}

const cap = (s: string) => s[0] + s.slice(1).toLowerCase();
