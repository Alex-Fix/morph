import { describe, expect, it } from 'vitest';
import { CronError, describe as explain, nextRuns, parseCron } from './cron';
import { formatRun, formats, parseInstant, relative, TimeError } from './time';

const NOW = new Date('2026-12-13T10:30:00Z');

describe('parseInstant', () => {
  it('reads seconds and milliseconds', () => {
    expect(parseInstant('1700000000').date.toISOString()).toBe('2023-11-14T22:13:20.000Z');
    expect(parseInstant('1700000000000').date.toISOString()).toBe('2023-11-14T22:13:20.000Z');
    expect(parseInstant('1700000000').source).toBe('seconds');
    expect(parseInstant('1700000000000').source).toBe('milliseconds');
  });
  it('reads ISO text, "now" and negatives', () => {
    expect(parseInstant('2026-12-13T10:30:00Z').date.getTime()).toBe(NOW.getTime());
    expect(parseInstant('now', NOW).date.getTime()).toBe(NOW.getTime());
    expect(parseInstant('-86400').date.toISOString()).toBe('1969-12-31T00:00:00.000Z');
  });
  it('rejects junk and out-of-range numbers', () => {
    expect(() => parseInstant('')).toThrow(TimeError);
    expect(() => parseInstant('banana')).toThrow(TimeError);
    expect(() => parseInstant('99999999999999999')).toThrow(TimeError);
  });
  it('formats a date in several ways', () => {
    const rows = formats(NOW, NOW);
    expect(rows.find((r) => r.label === 'Unix seconds')?.value).toBe(String(NOW.getTime() / 1000));
    expect(rows.find((r) => r.label === 'ISO 8601 (UTC)')?.value).toBe('2026-12-13T10:30:00.000Z');
    expect(rows.find((r) => r.label === 'Relative')?.value).toBe('now');
  });
  it('says how far away a time is', () => {
    expect(relative(new Date(NOW.getTime() + 3 * 3600_000), NOW)).toBe('in 3 hours');
    expect(relative(new Date(NOW.getTime() - 2 * 86400_000), NOW)).toBe('2 days ago');
  });
});

describe('cron', () => {
  it('rejects bad expressions with a reason', () => {
    expect(() => parseCron('')).toThrow(CronError);
    expect(() => parseCron('* * * *')).toThrow(/5 fields/);
    expect(() => parseCron('61 * * * *')).toThrow(/out of range/);
    expect(() => parseCron('*/0 * * * *')).toThrow(/step/);
    expect(() => parseCron('a * * * *')).toThrow(/not a valid/);
  });

  it('finds the next runs of an every-15-minutes weekday expression (UTC)', () => {
    const runs = nextRuns(parseCron('*/15 9-17 * * 1-5'), new Date('2026-12-11T17:50:00Z'), 4, true); // Friday evening
    expect(runs.map((d) => d.toISOString())).toEqual([
      '2026-12-14T09:00:00.000Z', '2026-12-14T09:15:00.000Z', '2026-12-14T09:30:00.000Z', '2026-12-14T09:45:00.000Z',
    ]);
  });

  it('handles names, lists, steps and Sunday as 0 or 7', () => {
    const a = nextRuns(parseCron('30 6 * JAN,MAR SUN'), new Date('2026-12-13T00:00:00Z'), 2, true);
    expect(a.map((d) => d.toISOString())).toEqual(['2027-01-03T06:30:00.000Z', '2027-01-10T06:30:00.000Z']);
    const b = nextRuns(parseCron('0 0 * * 7'), new Date('2026-12-13T12:00:00Z'), 1, true);
    expect(b[0].toISOString()).toBe('2026-12-20T00:00:00.000Z');
  });

  it('runs on the day-of-month OR the weekday when both are given', () => {
    const runs = nextRuns(parseCron('0 12 1 * MON'), new Date('2026-12-01T13:00:00Z'), 2, true);
    expect(runs.map((d) => d.toISOString())).toEqual(['2026-12-07T12:00:00.000Z', '2026-12-14T12:00:00.000Z']);
  });

  it('supports shortcuts and stops for dates that never happen', () => {
    expect(nextRuns(parseCron('@daily'), new Date('2026-12-13T10:00:00Z'), 1, true)[0].toISOString()).toBe('2026-12-14T00:00:00.000Z');
    expect(nextRuns(parseCron('0 0 31 2 *'), NOW, 3, true)).toEqual([]);
  });

  it('explains expressions in words', () => {
    expect(explain(parseCron('*/15 * * * *'))).toBe('Every 15 minutes, every day');
    expect(explain(parseCron('30 9 * * 1-5'))).toBe('At 09:30, on Mon–Fri');
    expect(explain(parseCron('0 0 1 */3 *'))).toBe('At 00:00, on day 1 of the month, in Jan, Apr, Jul, Oct');
    expect(explain(parseCron('* * * * *'))).toBe('Every minute, every day');
    expect(explain(parseCron('*/15 9-17 * * 1-5'))).toBe('Every 15 minutes, 09:00–17:59, on Mon–Fri');
    expect(explain(parseCron('*/1 * * * *'))).toBe('Every minute, every day');
  });

  it('treats a leading * as "any" and rejects odd ranges', () => {
    const runs = nextRuns(parseCron('0 0 */2 * 1'), new Date('2026-12-01T01:00:00Z'), 1, true); // */2 dom AND Monday
    expect(runs[0].getUTCDay()).toBe(1);
    expect(() => parseCron('1-2-3 * * * *')).toThrow(/not a valid range/);
    expect(() => parseCron('- * * * *')).toThrow(CronError);
  });
});

describe('formatRun', () => {
  it('formats local and UTC run times without throwing', () => {
    const d = new Date('2026-12-14T09:15:00Z');
    expect(formatRun(d, true)).toMatch(/Mon/);
    expect(formatRun(d, true)).toMatch(/2026/);
    expect(() => formatRun(d, false)).not.toThrow();
  });
});

describe('cron in a time zone', () => {
  const from = new Date('2026-12-14T10:00:00Z');
  it('lists wall-clock times in the chosen zone', async () => {
    const { parseCron, nextRunsIn } = await import('./cron');
    const runs = nextRunsIn(parseCron('30 9 * * *'), from, 3, 'Asia/Tokyo');
    expect(runs.map((d) => d.toISOString())).toEqual(['2026-12-15T00:30:00.000Z', '2026-12-16T00:30:00.000Z', '2026-12-17T00:30:00.000Z']);
  });
  it('uses the zone for day of week and month', async () => {
    const { parseCron, nextRunsIn } = await import('./cron');
    // 20:00 UTC Sunday is already Monday 07:00 in Sydney, so Monday 09:00 there is 22:00 UTC the same day.
    const r = nextRunsIn(parseCron('0 9 * * 1'), new Date('2026-12-13T20:00:00Z'), 1, 'Australia/Sydney');
    expect(r[0].toISOString()).toBe('2026-12-13T22:00:00.000Z');
  });
  it('skips a time that does not exist on a clock change and keeps going', async () => {
    const { parseCron, nextRunsIn } = await import('./cron');
    const r = nextRunsIn(parseCron('30 2 * * *'), new Date('2026-03-27T12:00:00Z'), 3, 'Europe/Berlin');
    expect(r.map((d) => d.toISOString())).toEqual(['2026-03-28T01:30:00.000Z', '2026-03-30T00:30:00.000Z', '2026-03-31T00:30:00.000Z']);
  });
  it('finds rare schedules and returns nothing for impossible ones', async () => {
    const { parseCron, nextRunsIn } = await import('./cron');
    expect(nextRunsIn(parseCron('0 0 29 2 *'), from, 1, 'UTC')[0].toISOString()).toBe('2028-02-29T00:00:00.000Z');
    expect(nextRunsIn(parseCron('0 0 31 2 *'), from, 1, 'UTC')).toEqual([]);
  });
  it('is quick for every-minute schedules and rejects unknown zones', async () => {
    const { parseCron, nextRunsIn } = await import('./cron');
    const t = Date.now();
    const r = nextRunsIn(parseCron('* * * * *'), new Date('2026-12-14T04:58:30Z'), 5, 'America/New_York');
    expect(r.map((d) => d.toISOString().slice(11, 16))).toEqual(['04:59', '05:00', '05:01', '05:02', '05:03']);
    expect(Date.now() - t).toBeLessThan(500);
    expect(() => nextRunsIn(parseCron('* * * * *'), from, 1, 'Nope/Zone')).toThrow();
  });
});
