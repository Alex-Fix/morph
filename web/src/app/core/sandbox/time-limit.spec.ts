import { describe, expect, it } from 'vitest';
import { DEFAULT_TIME_LIMIT, parseTimeLimit, TIME_LIMITS } from './time-limit';

describe('time limit', () => {
  it('defaults to 30 seconds', () => {
    expect(parseTimeLimit(undefined)).toBe(30_000);
    expect(parseTimeLimit('')).toBe(30_000);
    expect(parseTimeLimit('banana')).toBe(30_000);
    expect(parseTimeLimit('-5')).toBe(30_000);
    expect(parseTimeLimit(DEFAULT_TIME_LIMIT)).toBe(30_000);
  });
  it('knows every offered choice, up to 5 minutes, and "off"', () => {
    expect(TIME_LIMITS.map((l) => parseTimeLimit(l.id))).toEqual([5_000, 10_000, 30_000, 60_000, 300_000, 0]);
    expect(parseTimeLimit('OFF')).toBe(0);
    expect(parseTimeLimit(60)).toBe(60_000);
    expect(Math.max(...TIME_LIMITS.map((l) => l.seconds))).toBe(300);
  });
});
