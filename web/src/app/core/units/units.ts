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
  { id: 'area', label: 'Area', units: [
    { id: 'm2', label: 'Square meters (m²)', factor: 1 }, { id: 'cm2', label: 'Square centimeters (cm²)', factor: 1e-4 }, { id: 'km2', label: 'Square kilometers (km²)', factor: 1e6 },
    { id: 'ha', label: 'Hectares (ha)', factor: 1e4 }, { id: 'in2', label: 'Square inches (in²)', factor: 0.00064516 }, { id: 'ft2', label: 'Square feet (ft²)', factor: 0.09290304 },
    { id: 'yd2', label: 'Square yards (yd²)', factor: 0.83612736 }, { id: 'ac', label: 'Acres', factor: 4046.8564224 }, { id: 'mi2', label: 'Square miles (mi²)', factor: 2589988.110336 } ] },
  { id: 'time', label: 'Time', units: [
    { id: 's', label: 'Seconds (s)', factor: 1 }, { id: 'ms', label: 'Milliseconds (ms)', factor: 0.001 }, { id: 'min', label: 'Minutes', factor: 60 },
    { id: 'h', label: 'Hours', factor: 3600 }, { id: 'd', label: 'Days', factor: 86400 }, { id: 'wk', label: 'Weeks', factor: 604800 },
    { id: 'yr', label: 'Years (365 days)', factor: 31536000 } ] },
  { id: 'pressure', label: 'Pressure', units: [
    { id: 'Pa', label: 'Pascals (Pa)', factor: 1 }, { id: 'kPa', label: 'Kilopascals (kPa)', factor: 1000 }, { id: 'bar', label: 'Bar', factor: 1e5 },
    { id: 'atm', label: 'Atmospheres (atm)', factor: 101325 }, { id: 'psi', label: 'PSI', factor: 6894.757293168 }, { id: 'mmHg', label: 'mmHg (torr)', factor: 133.322387415 } ] },
  { id: 'energy', label: 'Energy', units: [
    { id: 'J', label: 'Joules (J)', factor: 1 }, { id: 'kJ', label: 'Kilojoules (kJ)', factor: 1000 }, { id: 'cal', label: 'Calories (cal)', factor: 4.184 },
    { id: 'kcal', label: 'Kilocalories (kcal)', factor: 4184 }, { id: 'Wh', label: 'Watt-hours (Wh)', factor: 3600 }, { id: 'kWh', label: 'Kilowatt-hours (kWh)', factor: 3.6e6 },
    { id: 'BTU', label: 'BTU', factor: 1055.05585262 } ] },
  { id: 'power', label: 'Power', units: [
    { id: 'W', label: 'Watts (W)', factor: 1 }, { id: 'kW', label: 'Kilowatts (kW)', factor: 1000 }, { id: 'MW', label: 'Megawatts (MW)', factor: 1e6 },
    { id: 'hp', label: 'Horsepower (mechanical)', factor: 745.69987158227 }, { id: 'PS', label: 'Horsepower (metric, PS)', factor: 735.49875 } ] },
  { id: 'angle', label: 'Angle', units: [
    { id: 'deg', label: 'Degrees (°)', factor: 1 }, { id: 'rad', label: 'Radians', factor: 180 / Math.PI }, { id: 'grad', label: 'Gradians', factor: 0.9 }, { id: 'turn', label: 'Turns', factor: 360 } ] },
  { id: 'fuel', label: 'Fuel economy', units: [
    { id: 'l100', label: 'Liters per 100 km', factor: 1 }, { id: 'kpl', label: 'Kilometers per liter', factor: 1 }, { id: 'mpgus', label: 'Miles per gallon (US)', factor: 1 }, { id: 'mpguk', label: 'Miles per gallon (UK)', factor: 1 } ] },
  { id: 'temp', label: 'Temperature', units: [
    { id: 'C', label: 'Celsius (°C)', factor: 1 }, { id: 'F', label: 'Fahrenheit (°F)', factor: 1 }, { id: 'K', label: 'Kelvin (K)', factor: 1 } ] },
];

// Fuel economy is not linear: kilometers per liter and miles per gallon are the inverse of liters per 100 km.
const FUEL_K: Record<string, number> = { kpl: 100, mpgus: 235.214583333, mpguk: 282.480936331 };
const toL100 = (v: number, u: string) => (u === 'l100' ? v : FUEL_K[u]! / v);
const fromL100 = (l: number, u: string) => (u === 'l100' ? l : FUEL_K[u]! / l);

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
  if (cat.id === 'fuel') {
    if (value <= 0) throw new UnitError('Fuel economy must be more than zero.');
    const f = fromL100(toL100(value, from), to);
    if (!Number.isFinite(f)) throw new UnitError('That number is too small or too large to convert.');
    return f;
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

/** Spellings people write that are not a unit id. Keys are lower case. */
const UNIT_WORDS: Readonly<Record<string, string>> = { 'km/h': 'kmh', lbs: 'lb', hr: 'h', '°c': 'C', '°f': 'F', c: 'C', f: 'F', k: 'K' };
/** The unit to show first for the result, by the unit that was given. */
const USUAL_TARGET: Readonly<Record<string, string>> = { mi: 'km', km: 'mi', ft: 'm', m: 'ft', in: 'cm', cm: 'in', lb: 'kg', kg: 'lb', oz: 'g', g: 'oz', mph: 'kmh', kmh: 'mph', C: 'F', F: 'C', gal: 'l', l: 'gal', ml: 'floz' };
/** Categories whose unit ids clash with a more common reading ("ms" is milliseconds, not meters per second). */
const SKIP = new Set(['speed']);

/** What the converter is filled in with. */
export interface Conversion { category: string; amount: number; from: string; to: string }

/** The unit to show the result in when none was given. */
export function usualTarget(c: Category, from: string): string {
  return (c.units.find((x) => x.id === USUAL_TARGET[from]) ?? c.units.find((x) => x.id !== from)!).id;
}

/** "5 km", "12.5kg", "72 °F": the category, amount and units for the converter, or null. Reads at most 64 characters. */
export function parseQuantity(text: string): Conversion | null {
  const m = /^([-+]?\d+(?:[.,]\d+)?)\s?(.{1,8})$/.exec(text.trim().slice(0, 64));
  if (!m) return null;
  // "1,000" and "2,500" (one to three digits, then exactly three) are thousands; "1,5" and "0,25" are decimals.
  const amount = Number(/^[-+]?\d{1,3},\d{3}$/.test(m[1]!) ? m[1]!.replace(',', '') : m[1]!.replace(',', '.'));
  const word = m[2]!.replace(/\s+/g, '').toLowerCase();
  const id = UNIT_WORDS[word] ?? word;
  for (const c of CATEGORIES) {
    const u = c.units.find((x) => x.id === id) ?? c.units.find((x) => x.id.toLowerCase() === id);
    if (!u || (SKIP.has(c.id) && u.id !== 'kmh' && u.id !== 'mph')) continue;
    return { category: c.id, amount, from: u.id, to: usualTarget(c, u.id) };
  }
  return null;
}
