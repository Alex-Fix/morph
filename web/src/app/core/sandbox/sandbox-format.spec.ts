import { describe, expect, it } from 'vitest';
import { formatBytes, formatSeconds } from './sandbox-format';

describe('formatting', () => {
  it('formats sizes and seconds', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(200_000)).toBe('195 KB');
    expect(formatBytes(13_500_000)).toBe('13 MB');
    expect(formatSeconds(40)).toBe('0.04 s');
    expect(formatSeconds(1234)).toBe('1.2 s');
    expect(formatSeconds(75_000)).toBe('75 s');
    expect(formatSeconds(0, (n) => `${n} с`)).toBe('0.00 с');
    expect(formatSeconds(1234, (n) => `${n} sn`)).toBe('1.2 sn');
  });
});
