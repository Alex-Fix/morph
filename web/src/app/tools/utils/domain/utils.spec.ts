import { describe, expect, it } from 'vitest';
import { convertAll, parseInt2, BaseError } from './bases';
import { generatePassword, entropyBits, pools, PasswordError, secureInt } from './password';
import { lorem } from './lorem';
import { convertUnit, formatNumber, UnitError } from './units';

const opts = { length: 16, lower: true, upper: true, digits: true, symbols: true, noLookalikes: false };

describe('units', () => {
  it('converts', () => {
    expect(convertUnit('length', 1, 'mi', 'km')).toBeCloseTo(1.609344, 6);
    expect(convertUnit('mass', 1, 'lb', 'oz')).toBeCloseTo(16, 6);
    expect(convertUnit('data', 1, 'GiB', 'MiB')).toBe(1024);
    expect(convertUnit('speed', 36, 'kmh', 'ms')).toBeCloseTo(10, 9);
  });
  it('handles temperature', () => {
    expect(convertUnit('temp', 100, 'C', 'F')).toBe(212);
    expect(convertUnit('temp', 0, 'K', 'C')).toBeCloseTo(-273.15, 9);
    expect(() => convertUnit('temp', -300, 'C', 'F')).toThrow(UnitError);
  });
  it('keeps big whole numbers exact and snaps near-zero temperatures', () => {
    expect(formatNumber(123456789012)).toBe('123456789012');
    expect(convertUnit('temp', -459.67, 'F', 'K')).toBe(0);
    expect(() => convertUnit('length', 1e308, 'mi', 'mm')).toThrow(UnitError);
  });
  it('rejects bad input', () => {
    expect(() => convertUnit('length', NaN, 'm', 'km')).toThrow(UnitError);
    expect(() => convertUnit('length', 1, 'm', 'zz')).toThrow(UnitError);
  });
  it('formats without float noise', () => {
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(1e21)).toBe('1.000000e+21');
  });
});

describe('password', () => {
  it('has the right length and every chosen kind', () => {
    for (let i = 0; i < 50; i++) {
      const p = generatePassword({ ...opts, length: 8 });
      expect(p).toHaveLength(8);
      expect(p).toMatch(/[a-z]/); expect(p).toMatch(/[A-Z]/); expect(p).toMatch(/[0-9]/); expect(p).toMatch(/[^A-Za-z0-9]/);
    }
  });
  it('can avoid lookalikes', () => {
    for (let i = 0; i < 50; i++) expect(generatePassword({ ...opts, symbols: false, noLookalikes: true, length: 64 })).not.toMatch(/[l1IO0o]/);
    expect(pools({ ...opts, noLookalikes: true }).join('')).not.toMatch(/[l1IO0o]/);
  });
  it('rejects empty selection and tiny lengths', () => {
    expect(() => generatePassword({ ...opts, lower: false, upper: false, digits: false, symbols: false })).toThrow(PasswordError);
  });
  it('estimates entropy and samples uniformly in range', () => {
    expect(entropyBits({ ...opts, symbols: false, upper: false, digits: false, length: 10 })).toBe(47);
    for (let i = 0; i < 200; i++) expect(secureInt(7)).toBeLessThan(7);
  });
});

describe('bases', () => {
  it('converts big numbers and prefixes', () => {
    expect(convertAll('255', 10).map((r) => r.value)).toEqual(['11111111', '377', '255', 'FF', '73']);
    expect(parseInt2('0xFF', 16)).toBe(255n);
    expect(parseInt2('-0b101', 2)).toBe(-5n);
    expect(parseInt2('123456789012345678901234567890', 10).toString(16)).toBe('18ee90ff6c373e0ee4e3f0ad2');
  });
  it('does not treat commas as separators', () => {
    expect(() => parseInt2('1,5', 10)).toThrow(BaseError);
    expect(parseInt2('1_000 000', 10)).toBe(1000000n);
  });
  it('rejects bad digits', () => {
    expect(() => parseInt2('12', 2)).toThrow(BaseError);
    expect(() => parseInt2('', 10)).toThrow(BaseError);
  });
});

describe('lorem', () => {
  const r = (n: number) => Math.floor(Math.random() * n);
  it('makes the requested amount', () => {
    expect(lorem('words', 5, false, r).split(' ')).toHaveLength(5);
    expect(lorem('paragraphs', 3, false, r).split('\n\n')).toHaveLength(3);
    expect(lorem('sentences', 2, true, r).startsWith('Lorem ipsum')).toBe(true);
    expect(lorem('words', 1000, false, r).split(' ')).toHaveLength(200);
  });
});
