export interface Instant {
  date: Date;
  /** How the input was read. */
  source: 'seconds' | 'milliseconds' | 'text' | 'now';
}

/** 1e11 seconds is the year 5138 and 1e11 milliseconds is 1973, so anything bigger is milliseconds. */
const MS_THRESHOLD = 1e11;
const MAX_MS = 8.64e15;

export class TimeError extends Error {}

export function parseInstant(input: string, now: Date = new Date()): Instant {
  const s = input.trim();
  if (!s) throw new TimeError('Enter a Unix timestamp or a date.');
  if (s.toLowerCase() === 'now') return { date: new Date(now.getTime()), source: 'now' };
  if (/^[+-]?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    const ms = Math.abs(n) >= MS_THRESHOLD ? n : n * 1000;
    if (Math.abs(ms) > MAX_MS) throw new TimeError('That number is outside the range dates can represent.');
    return { date: new Date(Math.round(ms)), source: Math.abs(n) >= MS_THRESHOLD ? 'milliseconds' : 'seconds' };
  }
  const t = Date.parse(s);
  if (Number.isNaN(t)) throw new TimeError('Could not read that as a time. Try a Unix timestamp or a date like 2026-12-13T10:30:00Z.');
  return { date: new Date(t), source: 'text' };
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86400], ['month', 30 * 86400], ['week', 7 * 86400], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1],
];

export function relative(date: Date, now: Date = new Date()): string {
  const diff = Math.round((date.getTime() - now.getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  for (const [unit, secs] of UNITS) {
    if (Math.abs(diff) >= secs || unit === 'second') return rtf.format(Math.trunc(diff / secs), unit);
  }
  return rtf.format(0, 'second');
}

export interface TimeRow { label: string; value: string }

export function formats(date: Date, now: Date = new Date()): TimeRow[] {
  const local = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'long' }).format(date);
  return [
    { label: 'ISO 8601 (UTC)', value: date.toISOString() },
    { label: 'Local time', value: local },
    { label: 'UTC', value: date.toUTCString() },
    { label: 'Unix seconds', value: String(Math.floor(date.getTime() / 1000)) },
    { label: 'Unix milliseconds', value: String(date.getTime()) },
    { label: 'Relative', value: relative(date, now) },
  ];
}

/** A run time written in the given IANA time zone, with the zone name. */
export function formatRunIn(date: Date, zone: string): string {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: zone, timeZoneName: 'short' }).format(date);
}

/** A readable date and time for a cron run, in local time or UTC. */
export function formatRun(date: Date, utc: boolean): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: utc ? 'UTC' : undefined,
  }).format(date);
}
