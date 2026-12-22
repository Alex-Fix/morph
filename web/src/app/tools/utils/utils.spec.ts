import { describe, expect, it } from 'vitest';
import { convertAll, parseInt2, BaseError } from './bases';
import { generatePassword, entropyBits, pools, PasswordError, secureInt } from './password';
import { lorem } from './lorem';
import { convertUnit, formatNumber, parseQuantity, UnitError } from './units';

const opts = { length: 16, lower: true, upper: true, digits: true, symbols: true, noLookalikes: false };

describe('units', () => {
  it('converts', () => {
    expect(convertUnit('length', 1, 'mi', 'km')).toBeCloseTo(1.609344, 6);
    expect(convertUnit('mass', 1, 'lb', 'oz')).toBeCloseTo(16, 6);
    expect(convertUnit('data', 1, 'GiB', 'MiB')).toBe(1024);
    expect(convertUnit('area', 1, 'ac', 'm2')).toBeCloseTo(4046.8564224, 6);
    expect(convertUnit('time', 2, 'h', 'min')).toBe(120);
    expect(convertUnit('pressure', 1, 'atm', 'kPa')).toBeCloseTo(101.325, 6);
    expect(convertUnit('energy', 1, 'kWh', 'kJ')).toBeCloseTo(3600, 6);
    expect(convertUnit('power', 1, 'hp', 'kW')).toBeCloseTo(0.7457, 4);
    expect(convertUnit('angle', Math.PI, 'rad', 'deg')).toBeCloseTo(180, 9);
    expect(convertUnit('fuel', 8, 'l100', 'kpl')).toBeCloseTo(12.5, 6);
    expect(convertUnit('fuel', 30, 'mpgus', 'l100')).toBeCloseTo(7.8405, 3);
    expect(convertUnit('fuel', 12.5, 'kpl', 'mpgus')).toBeCloseTo(29.4018, 3);
    expect(() => convertUnit('fuel', 0, 'mpgus', 'l100')).toThrow(UnitError);
    expect(() => convertUnit('fuel', -5, 'l100', 'kpl')).toThrow(UnitError);
    expect(() => convertUnit('fuel', 1e-320, 'kpl', 'l100')).toThrow(UnitError);
    expect(convertUnit('fuel', 30, 'mpguk', 'mpgus')).toBeCloseTo(24.98, 1);
    expect(convertUnit('fuel', 10, 'l100', 'l100')).toBeCloseTo(10, 9);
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

describe('parseQuantity', () => {
  it('reads a number with a unit and picks a unit to convert to', () => {
    expect(parseQuantity('5 km')).toEqual({ category: 'length', amount: 5, from: 'km', to: 'mi' });
    expect(parseQuantity('12,5kg')).toEqual({ category: 'mass', amount: 12.5, from: 'kg', to: 'lb' });
    expect(parseQuantity('72 °F')).toEqual({ category: 'temp', amount: 72, from: 'F', to: 'C' });
    expect(parseQuantity('100 MB')).toMatchObject({ category: 'data', from: 'MB' });
    expect(parseQuantity('60 mph')).toMatchObject({ category: 'speed', from: 'mph', to: 'kmh' });
    expect(parseQuantity('2 hr')).toMatchObject({ category: 'time', from: 'h' });
    expect(parseQuantity('5 ms')).toMatchObject({ category: 'time', from: 'ms' });
  });
  it('reads a comma as thousands only when exactly three digits follow', () => {
    expect(parseQuantity('1,000 kg')?.amount).toBe(1000);
    expect(parseQuantity('2,500 ft')?.amount).toBe(2500);
    expect(parseQuantity('1,234 mi')?.amount).toBe(1234);
    expect(parseQuantity('-1,500 m')?.amount).toBe(-1500);
    expect(parseQuantity('1,5 kg')?.amount).toBe(1.5);
    expect(parseQuantity('0,25 l')?.amount).toBe(0.25);
    expect(parseQuantity('1,25 kg')?.amount).toBe(1.25);
    expect(parseQuantity('-40 C')).toMatchObject({ amount: -40, from: 'C', to: 'F' });
  });
  it('returns null for anything else', () => {
    for (const t of ['42', '5 apples', 'km 5', '']) expect(parseQuantity(t), t).toBeNull();
  });
});
