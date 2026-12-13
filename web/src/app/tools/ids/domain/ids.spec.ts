import { describe, expect, it } from 'vitest';
import { clampCount, generate, timeOf, ulid, uuidV4, uuidV7 } from './ids';

const fixed = (n: number) => new Uint8Array(n).map((_, i) => (i * 37 + 11) & 0xff);

describe('ids', () => {
  it('builds a v4 UUID with the right version and variant', () => {
    expect(uuidV4()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(uuidV4(fixed)).toBe(uuidV4(fixed));
  });

  it('builds a v7 UUID that carries the timestamp', () => {
    const now = 1_700_000_000_123;
    const id = uuidV7(now, fixed);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(timeOf(id)?.getTime()).toBe(now);
  });

  it('builds a ULID of 26 Crockford characters with the timestamp first', () => {
    const now = 1_700_000_000_123;
    const id = ulid(now, fixed);
    expect(id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(timeOf(id)?.getTime()).toBe(now);
    // known value: ULID timestamp of 0 is ten zeros
    expect(ulid(0, fixed).startsWith('0000000000')).toBe(true);
  });

  it('keeps v7 and ULID batches in sort order', () => {
    for (const kind of ['uuid7', 'ulid'] as const) {
      const ids = generate({ kind, count: 50, uppercase: false, hyphens: true }, 1_700_000_000_000);
      expect([...ids].sort()).toEqual(ids);
      expect(new Set(ids).size).toBe(50);
    }
  });

  it('applies the formatting options', () => {
    const [a] = generate({ kind: 'uuid4', count: 1, uppercase: true, hyphens: false });
    expect(a).toMatch(/^[0-9A-F]{32}$/);
    const [b] = generate({ kind: 'ulid', count: 1, uppercase: false, hyphens: true });
    expect(b).toMatch(/^[0-9a-hjkmnp-tv-z]{26}$/);
  });

  it('clamps the count', () => {
    expect(clampCount(0)).toBe(1);
    expect(clampCount(99999)).toBe(1000);
    expect(clampCount(NaN)).toBe(1);
    expect(clampCount(2.9)).toBe(2);
  });

  it('has no time in a v4 UUID or junk', () => {
    expect(timeOf(uuidV4())).toBeNull();
    expect(timeOf('nope')).toBeNull();
  });
});
