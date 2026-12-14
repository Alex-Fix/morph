import { describe, expect, it } from 'vitest';
import { convertToZones, isZone, offsetLabel, offsetMinutes, zonedToInstant, ZoneError } from './zones';

const iso = (ms: number) => new Date(ms).toISOString();

describe('time zones', () => {
  it('knows offsets, including half hours and daylight saving', () => {
    expect(offsetMinutes(Date.UTC(2026, 0, 15, 12), 'Asia/Kolkata')).toBe(330);
    expect(offsetMinutes(Date.UTC(2026, 0, 15, 12), 'America/New_York')).toBe(-300);
    expect(offsetMinutes(Date.UTC(2026, 6, 15, 12), 'America/New_York')).toBe(-240);
    expect(offsetMinutes(Date.UTC(2026, 6, 15, 12), 'UTC')).toBe(0);
    expect(offsetLabel(330)).toBe('UTC+05:30');
    expect(offsetLabel(-300)).toBe('UTC-05:00');
  });
  it('turns a wall-clock time in a zone into an instant', () => {
    expect(iso(zonedToInstant('2026-12-13 10:30', 'America/New_York').ms)).toBe('2026-12-13T15:30:00.000Z');
    expect(iso(zonedToInstant('2026-07-01T10:30', 'Europe/London').ms)).toBe('2026-07-01T09:30:00.000Z');
    expect(iso(zonedToInstant('2026-12-13 10:30', 'Asia/Kolkata').ms)).toBe('2026-12-13T05:00:00.000Z');
  });
  it('handles a time skipped by a clock change', () => {
    const r = zonedToInstant('2026-03-29 02:30', 'Europe/Berlin');
    expect(r.shifted).toBe(true);
    expect(iso(r.ms)).toBe('2026-03-29T01:30:00.000Z');
  });
  it('picks the first of a repeated time', () => {
    const r = zonedToInstant('2026-10-25 02:30', 'Europe/Berlin');
    expect(iso(r.ms)).toBe('2026-10-25T00:30:00.000Z');
  });
  it('rejects bad input with plain messages', () => {
    expect(() => zonedToInstant('tomorrow', 'UTC')).toThrow(ZoneError);
    expect(() => zonedToInstant('2026-02-30 10:00', 'UTC')).toThrow(/not a real/);
    expect(() => zonedToInstant('2026-01-01 10:00', 'Mars/Base')).toThrow(/Unknown time zone/);
    expect(isZone('Europe/Paris')).toBe(true);
    expect(isZone('Nope/Nope')).toBe(false);
  });
  it('handles southern hemisphere and quarter-hour zones', () => {
    // Sydney clocks go forward on 2026-10-04 (02:00 -> 03:00) and back on 2026-04-05 (03:00 -> 02:00).
    const gap = zonedToInstant('2026-10-04 02:30', 'Australia/Sydney');
    expect(gap.shifted).toBe(true);
    expect(iso(gap.ms)).toBe('2026-10-03T16:30:00.000Z');
    expect(iso(zonedToInstant('2026-04-05 02:30', 'Australia/Sydney').ms)).toBe('2026-04-04T15:30:00.000Z');
    expect(iso(zonedToInstant('2026-12-13 10:30', 'Asia/Kathmandu').ms)).toBe('2026-12-13T04:45:00.000Z');
    expect(offsetLabel(offsetMinutes(Date.UTC(2026, 11, 13), 'Asia/Kathmandu'))).toBe('UTC+05:45');
  });
  it('rejects years it cannot handle exactly', () => {
    expect(() => zonedToInstant('0050-01-01 10:00', 'UTC')).toThrow(/1900 and 2200/);
    expect(() => zonedToInstant('1850-01-01 10:00', 'Europe/Amsterdam')).toThrow(/1900 and 2200/);
  });
  it('converts to many zones and flags day changes', () => {
    const ms = Date.UTC(2026, 11, 13, 23, 0);
    const rows = convertToZones(ms, 'UTC', ['UTC', 'Asia/Tokyo', 'America/Los_Angeles']);
    expect(rows[0]).toMatchObject({ time: '23:00', date: '2026-12-13', dayShift: 0 });
    expect(rows[1]).toMatchObject({ time: '08:00', date: '2026-12-14', dayShift: 1, offset: 'UTC+09:00' });
    expect(rows[2]).toMatchObject({ time: '15:00', date: '2026-12-13', dayShift: 0 });
  });
});
