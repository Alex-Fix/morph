/** Time zone conversion with the browser's own tz database (Intl). Pure functions, no state. */

export class ZoneError extends Error {}

export const COMMON_ZONES = ['UTC', 'America/Los_Angeles', 'America/New_York', 'America/Sao_Paulo', 'Europe/London', 'Europe/Berlin', 'Africa/Lagos', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney'] as const;

export function allZones(): string[] {
  const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  const list = typeof fn === 'function' ? fn.call(Intl, 'timeZone') : [...COMMON_ZONES];
  return list.includes('UTC') ? list : ['UTC', ...list];
}

export function isZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

interface Parts { y: number; mo: number; d: number; h: number; mi: number; s: number }

function partsIn(ms: number, zone: string): Parts {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(new Date(ms))) if (p.type !== 'literal') o[p.type] = Number(p.value);
  return { y: o['year'], mo: o['month'], d: o['day'], h: o['hour'] % 24, mi: o['minute'], s: o['second'] };
}

/** Offset of a zone from UTC at an instant, in minutes (east is positive). */
export function offsetMinutes(ms: number, zone: string): number {
  const p = partsIn(ms, zone);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/**
 * The instant for a wall-clock time in a zone ("2026-03-29 02:30" in Europe/Berlin).
 * For a time that does not exist (spring forward) the clock is moved forward; for one that happens twice
 * (fall back) the first one is used. `shifted` tells the caller when that happened.
 */
export function zonedToInstant(local: string, zone: string): { ms: number; shifted: boolean } {
  const m = /^\s*(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?\s*$/.exec(local);
  if (!m) throw new ZoneError('Enter a date and time like 2026-12-13 10:30.');
  if (!isZone(zone)) throw new ZoneError('Unknown time zone.');
  if (Number(m[1]) < 1900 || Number(m[1]) > 2200) throw new ZoneError('Use a year between 1900 and 2200.');
  const [y, mo, d, h, mi, s] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number);
  const naive = Date.UTC(y, mo - 1, d, h, mi, s);
  if (new Date(naive).getUTCMonth() !== mo - 1 || h > 23 || mi > 59 || s > 59) throw new ZoneError('That is not a real date and time.');
  // Around a clock change two offsets are possible: the one a day before and the one a day after.
  const before = offsetMinutes(naive - 86400000, zone);
  const after = offsetMinutes(naive + 86400000, zone);
  const matches = (ms: number) => { const q = partsIn(ms, zone); return q.h === h && q.mi === mi && q.d === d; };
  const valid = [...new Set([before, after])].map((o) => naive - o * 60000).filter(matches);
  // A time that happens twice uses the earlier instant; one that was skipped moves forward with the old offset.
  if (valid.length > 0) return { ms: Math.min(...valid), shifted: false };
  return { ms: naive - before * 60000, shifted: true };
}

export interface ZoneRow { zone: string; time: string; date: string; offset: string; dayShift: number }

export function offsetLabel(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const a = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

/** How a given instant reads in each zone. dayShift is -1, 0 or 1 compared with the source zone's calendar day. */
export function convertToZones(ms: number, source: string, targets: readonly string[]): ZoneRow[] {
  const src = partsIn(ms, source);
  const srcDay = Date.UTC(src.y, src.mo - 1, src.d);
  return targets.map((zone) => {
    if (!isZone(zone)) throw new ZoneError('Unknown time zone.');
    const p = partsIn(ms, zone);
    const day = Date.UTC(p.y, p.mo - 1, p.d);
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      zone,
      time: `${pad(p.h)}:${pad(p.mi)}`,
      date: `${p.y}-${pad(p.mo)}-${pad(p.d)}`,
      offset: offsetLabel(offsetMinutes(ms, zone)),
      dayShift: Math.round((day - srcDay) / 86400000),
    };
  });
}
