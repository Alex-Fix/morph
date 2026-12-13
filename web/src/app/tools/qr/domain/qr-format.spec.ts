import { describe, expect, it } from 'vitest';
import { buildQr, QR_MAX_BYTES, toSvg } from './qr-format';

describe('qr-format', () => {
  it('builds a square matrix with finder patterns', () => {
    const m = buildQr('https://example.com', 'M');
    expect(m.size).toBeGreaterThanOrEqual(21);
    expect(m.dark.length).toBe(m.size);
    // top-left finder pattern: solid 7x7 ring, dark corner
    expect(m.dark[0][0]).toBe(true);
    expect(m.dark[0][6]).toBe(true);
    expect(m.dark[1][1]).toBe(false);
    expect(m.dark[3][3]).toBe(true);
  });
  it('is deterministic and grows with the text', () => {
    expect(buildQr('abc', 'L').dark).toEqual(buildQr('abc', 'L').dark);
    expect(buildQr('x'.repeat(300), 'L').size).toBeGreaterThan(buildQr('x', 'L').size);
  });
  it('supports non-ASCII text', () => expect(buildQr('zażółć 🙂', 'Q').size).toBeGreaterThan(0));
  it('rejects empty and oversized input', () => {
    expect(() => buildQr('', 'M')).toThrow();
    expect(() => buildQr('x'.repeat(QR_MAX_BYTES + 1), 'L')).toThrow();
    expect(() => buildQr('x'.repeat(2000), 'H')).toThrow(/too long/);
  });
  it('renders an svg with the quiet zone', () => {
    const m = buildQr('hi', 'L');
    const svg = toSvg(m);
    expect(svg).toContain(`viewBox="0 0 ${m.size + 8} ${m.size + 8}"`);
    expect(svg.startsWith('<svg')).toBe(true);
  });
});
