export interface Unit { id: string; label: string; factor: number }
export interface Category { id: string; label: string; units: readonly Unit[] }

// Factors convert to the category's base unit (first entry).
export const CATEGORIES: readonly Category[] = [
  { id: 'length', label: 'Length', units: [
    { id: 'm', label: 'Meters (m)', factor: 1 }, { id: 'km', label: 'Kilometers (km)', factor: 1000 }, { id: 'cm', label: 'Centimeters (cm)', factor: 0.01 },
    { id: 'mm', label: 'Millimeters (mm)', factor: 0.001 }, { id: 'in', label: 'Inches (in)', factor: 0.0254 }, { id: 'ft', label: 'Feet (ft)', factor: 0.3048 },
    { id: 'yd', label: 'Yards (yd)', factor: 0.9144 }, { id: 'mi', label: 'Miles (mi)', factor: 1609.344 }, { id: 'nmi', label: 'Nautical miles', factor: 1852 } ] },
  { id: 'mass', label: 'Weight', units: [
    { id: 'kg', label: 'Kilograms (kg)', factor: 1 }, { id: 'g', label: 'Grams (g)', factor: 0.001 }, { id: 'mg', label: 'Milligrams (mg)', factor: 1e-6 },
    { id: 't', label: 'Metric tons (t)', factor: 1000 }, { id: 'lb', label: 'Pounds (lb)', factor: 0.45359237 }, { id: 'oz', label: 'Ounces (oz)', factor: 0.028349523125 },
    { id: 'st', label: 'Stone (st)', factor: 6.35029318 } ] },
  { id: 'volume', label: 'Volume', units: [
    { id: 'l', label: 'Liters (L)', factor: 1 }, { id: 'ml', label: 'Milliliters (mL)', factor: 0.001 }, { id: 'm3', label: 'Cubic meters (m³)', factor: 1000 },
    { id: 'tsp', label: 'Teaspoons (US)', factor: 0.00492892159375 }, { id: 'tbsp', label: 'Tablespoons (US)', factor: 0.01478676478125 },
    { id: 'floz', label: 'Fluid ounces (US)', factor: 0.0295735295625 }, { id: 'cup', label: 'Cups (US)', factor: 0.2365882365 },
    { id: 'pt', label: 'Pints (US)', factor: 0.473176473 }, { id: 'gal', label: 'Gallons (US)', factor: 3.785411784 } ] },
  { id: 'speed', label: 'Speed', units: [
    { id: 'ms', label: 'Meters/second', factor: 1 }, { id: 'kmh', label: 'Kilometers/hour', factor: 1 / 3.6 }, { id: 'mph', label: 'Miles/hour', factor: 0.44704 },
    { id: 'kn', label: 'Knots', factor: 1852 / 3600 }, { id: 'fps', label: 'Feet/second', factor: 0.3048 } ] },
  { id: 'data', label: 'Data', units: [
    { id: 'B', label: 'Bytes (B)', factor: 1 }, { id: 'KB', label: 'Kilobytes (KB, 1000)', factor: 1e3 }, { id: 'MB', label: 'Megabytes (MB)', factor: 1e6 },
    { id: 'GB', label: 'Gigabytes (GB)', factor: 1e9 }, { id: 'TB', label: 'Terabytes (TB)', factor: 1e12 }, { id: 'KiB', label: 'Kibibytes (KiB, 1024)', factor: 1024 },
    { id: 'MiB', label: 'Mebibytes (MiB)', factor: 1024 ** 2 }, { id: 'GiB', label: 'Gibibytes (GiB)', factor: 1024 ** 3 }, { id: 'TiB', label: 'Tebibytes (TiB)', factor: 1024 ** 4 }, { id: 'bit', label: 'Bits', factor: 0.125 } ] },
  { id: 'temp', label: 'Temperature', units: [
    { id: 'C', label: 'Celsius (°C)', factor: 1 }, { id: 'F', label: 'Fahrenheit (°F)', factor: 1 }, { id: 'K', label: 'Kelvin (K)', factor: 1 } ] },
];

export class UnitError extends Error {}

const toCelsius = (v: number, u: string) => (u === 'F' ? ((v - 32) * 5) / 9 : u === 'K' ? v - 273.15 : v);
const fromCelsius = (c: number, u: string) => (u === 'F' ? (c * 9) / 5 + 32 : u === 'K' ? c + 273.15 : c);

export function convertUnit(category: string, value: number, from: string, to: string): number {
  const cat = CATEGORIES.find((c) => c.id === category);
  const a = cat?.units.find((u) => u.id === from);
  const b = cat?.units.find((u) => u.id === to);
  if (!cat || !a || !b) throw new UnitError('Unknown unit.');
  if (!Number.isFinite(value)) throw new UnitError('Enter a number.');
  if (cat.id === 'temp') {
    let c = toCelsius(value, from);
    if (c < -273.15 - 1e-9) throw new UnitError('That is below absolute zero.');
    c = Math.max(c, -273.15);
    const out = fromCelsius(c, to);
    return Math.abs(out) < 1e-9 ? 0 : out;
  }
  const r = (value * a.factor) / b.factor;
  if (!Number.isFinite(r)) throw new UnitError('That number is too large to convert.');
  return r;
}

/** Up to 10 significant digits, without float noise like 0.30000000000000004. */
export function formatNumber(n: number): string {
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (Number.isInteger(n) && abs < 1e15) return String(n);
  if (abs >= 1e15 || abs < 1e-9) return n.toExponential(6);
  return String(Number(n.toPrecision(10)));
}
