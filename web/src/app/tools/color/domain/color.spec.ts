import { describe, expect, it } from 'vitest';
import { ColorError, contrast, formatColor, hslToRgb, oklchToRgb, parseColor, rgbToOklch, toHex } from './color';

describe('color', () => {
  it('parses hex, rgb, hsl and oklch', () => {
    expect(parseColor('#06c')).toEqual({ r: 0, g: 102, b: 204 });
    expect(parseColor('0066CC')).toEqual({ r: 0, g: 102, b: 204 });
    expect(parseColor('rgb(0, 102, 204)')).toEqual({ r: 0, g: 102, b: 204 });
    expect(parseColor('rgb(0 102 204)')).toEqual({ r: 0, g: 102, b: 204 });
    expect(parseColor('hsl(210, 100%, 40%)')).toEqual({ r: 0, g: 102, b: 204 });
    expect(parseColor('oklch(62.8% 0.2577 29.23)')).toEqual({ r: 255, g: 0, b: 0 });
  });

  it('rejects junk', () => {
    expect(() => parseColor('banana')).toThrow(ColorError);
    expect(() => parseColor('rgb(300, 0, 0)')).toThrow(ColorError);
    expect(() => parseColor('#12')).toThrow(ColorError);
    expect(() => parseColor('hsl(foo, 50%, 50%)')).toThrow(ColorError);
    expect(() => parseColor('oklch(x 0.1 20)')).toThrow(ColorError);
    expect(parseColor('hsl(210, 100%, 150%)')).toEqual({ r: 255, g: 255, b: 255 });
    expect(toHex(parseColor('hsl(0, 0%, -20%)'))).toBe('#000000');
  });

  it('matches known conversions', () => {
    const red = formatColor({ r: 255, g: 0, b: 0 });
    expect(red).toEqual({ hex: '#ff0000', rgb: 'rgb(255, 0, 0)', hsl: 'hsl(0, 100%, 50%)', oklch: 'oklch(62.8% 0.258 29.2)' });
    expect(formatColor({ r: 255, g: 255, b: 255 }).oklch).toBe('oklch(100.0% 0.000 0.0)');
    expect(toHex(hslToRgb(120, 1, 0.25))).toBe('#008000');
  });

  it('round-trips through OKLCH', () => {
    for (const c of [{ r: 12, g: 200, b: 99 }, { r: 250, g: 10, b: 130 }, { r: 80, g: 80, b: 80 }]) {
      const o = rgbToOklch(c);
      expect(oklchToRgb(o.l, o.c, o.h)).toEqual(c);
    }
  });

  it('computes WCAG contrast', () => {
    expect(contrast({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }).ratio).toBeCloseTo(21, 5);
    const grey = contrast(parseColor('#767676'), parseColor('#fff'));
    expect(grey.ratio).toBeCloseTo(4.54, 2);
    expect(grey.aaNormal).toBe(true);
    expect(grey.aaaNormal).toBe(false);
    const light = contrast(parseColor('#888'), parseColor('#fff'));
    expect(light.aaNormal).toBe(false);
    expect(light.aaLarge).toBe(true);
  });
});
