import { fold } from '../search/match';
import { CATEGORIES, type Conversion, UnitError, convertUnit, formatNumber, usualTarget } from './units';

/**
 * "10 km in miles" typed in a search box. Pure: no Angular, no DOM. It reads the words of the converter's units in English and in the
 * language shown. Spelling mistakes in a unit are not corrected: a wrong unit would give a wrong answer.
 */

export type Translate = (text: string) => string;

/** Nobody types a longer one. */
const MAX_LENGTH = 100;

/** The dictionary keys: the words of one unit, and the words between two units. Lists with commas, because a name can have more words. */
export const unitKey = (id: string): string => `search:unit:${id}`;
export const JOIN_KEY = 'search:unit-join';
/** "Degrees" alone: of an angle, or of the other temperature scale than the one named beside it. */
export const DEGREE_KEY = 'search:unit-degree';

/** Units with words of their own in every language, by category. `ms` is not among them: the id is there twice. */
export const COMMON_UNITS: Readonly<Record<string, readonly string[]>> = {
  length: ['m', 'km', 'cm', 'mm', 'in', 'ft', 'yd', 'mi'],
  mass: ['kg', 'g', 'mg', 't', 'lb', 'oz'],
  volume: ['l', 'ml', 'cup', 'gal', 'floz'],
  speed: ['kmh', 'mph'],
  area: ['m2', 'km2', 'ha', 'ft2', 'ac'],
  time: ['s', 'min', 'h', 'd', 'wk', 'yr'],
  temp: ['C', 'F', 'K'],
};

/** Speeds are limited to the two that people mean: "ms" is milliseconds. */
const SPEEDS = ['kmh', 'mph'];
/** "Grad" is a degree in German, not a gradian. Fuel economy has no short names. */
const left = (category: string, unit: string) => category === 'fuel' || unit === 'grad' || (category === 'speed' && !SPEEDS.includes(unit));

/** English words, by category and unit. The id itself always counts, and so do the symbols here. */
const ENGLISH: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  length: {
    m: 'meter, meters, metre, metres', km: 'kilometer, kilometers, kilometre, kilometres, kms', cm: 'centimeter, centimeters, centimetre, centimetres, cms',
    mm: 'millimeter, millimeters, millimetre, millimetres', in: 'inch, inches', ft: 'foot, feet', yd: 'yard, yards, yds', mi: 'mile, miles',
    nmi: 'nautical mile, nautical miles',
  },
  mass: {
    kg: 'kilogram, kilograms, kilogramme, kilogrammes, kilo, kilos, kgs', g: 'gram, grams, gramme, grammes', mg: 'milligram, milligrams',
    t: 'ton, tons, tonne, tonnes, metric ton, metric tons', lb: 'pound, pounds, lbs', oz: 'ounce, ounces', st: 'stone, stones',
  },
  volume: {
    l: 'liter, liters, litre, litres', ml: 'milliliter, milliliters, millilitre, millilitres', m3: 'cubic meter, cubic meters, cubic metre, cubic metres',
    tsp: 'teaspoon, teaspoons', tbsp: 'tablespoon, tablespoons', floz: 'fl oz, fluid ounce, fluid ounces', cup: 'cups', pt: 'pint, pints', gal: 'gallon, gallons',
  },
  speed: {
    kmh: 'km/h, kph, kilometers per hour, kilometres per hour, kilometers an hour, kilometres an hour, km per hour', mph: 'mi/h, miles per hour, miles an hour',
  },
  data: { B: 'byte, bytes', KB: 'kilobyte, kilobytes', MB: 'megabyte, megabytes', GB: 'gigabyte, gigabytes', TB: 'terabyte, terabytes', bit: 'bits' },
  area: {
    m2: 'square meter, square meters, square metre, square metres, sq m, sqm', cm2: 'square centimeter, square centimeters, square centimetre, square centimetres, sq cm',
    km2: 'square kilometer, square kilometers, square kilometre, square kilometres, sq km', ha: 'hectare, hectares', in2: 'square inch, square inches, sq in',
    ft2: 'square foot, square feet, sq ft, sqft', yd2: 'square yard, square yards, sq yd', ac: 'acre, acres', mi2: 'square mile, square miles, sq mi',
  },
  time: {
    s: 'second, seconds, sec, secs', ms: 'millisecond, milliseconds', min: 'minute, minutes, mins', h: 'hour, hours, hr, hrs', d: 'day, days',
    wk: 'week, weeks, wks', yr: 'year, years, yrs',
  },
  pressure: { Pa: 'pascal, pascals', atm: 'atmosphere, atmospheres', kPa: 'kilopascal, kilopascals' },
  energy: { J: 'joule, joules', kJ: 'kilojoule, kilojoules', cal: 'calorie, calories', kcal: 'kilocalorie, kilocalories', kWh: 'kilowatt hour, kilowatt hours', Wh: 'watt hour, watt hours' },
  power: { W: 'watt, watts', kW: 'kilowatt, kilowatts', MW: 'megawatt, megawatts', hp: 'horsepower' },
  angle: { rad: 'radian, radians', turn: 'turns' },
  temp: { C: 'celsius, degree celsius, degrees celsius, centigrade, degrees c', F: 'fahrenheit, degree fahrenheit, degrees fahrenheit, degrees f', K: 'kelvin, kelvins' },
};
const ENGLISH_DEGREE = 'deg, degree, degrees';
const ENGLISH_JOIN = 'in, to, into, as, =, equals, is how many, how many';

/** How a unit is written in the answer. Units that are not here have no short name everybody knows, so their full name is shown. */
const SYMBOLS: Readonly<Record<string, string>> = {
  l: 'L', ml: 'mL', m3: 'm³', kmh: 'km/h', mph: 'mph', m2: 'm²', cm2: 'cm²', km2: 'km²', in2: 'in²', ft2: 'ft²', yd2: 'yd²', mi2: 'mi²', deg: '°', C: '°C', F: '°F',
  ...Object.fromEntries('m km cm mm in ft yd mi nmi kg g mg t lb oz B KB MB GB TB KiB MiB GiB TiB ha s ms min h Pa kPa bar atm psi mmHg J kJ cal kcal Wh kWh BTU W kW MW rad K'.split(' ').map((x) => [x, x])),
};

/** On their own these are more often something else ("4K", "3D"). With a second unit there is no doubt. */
const NOT_ALONE = new Set(['k', 'd']);

/** Every place a word can stand for: category and unit, the words of the language shown first ("cal" is an inch in Polish). */
export interface UnitWords { units: ReadonlyMap<string, readonly (readonly [category: string, unit: string])[]>; join: ReadonlySet<string>; degree: ReadonlySet<string> }

/** One spelling for all: folded, "m²" as "m2", "°F" as "f", "fl. oz" as "fl oz", one space between words. */
function clean(s: string): string {
  return fold(s.replace(/²|\^2/g, '2').replace(/³|\^3/g, '3').replace(/°\s?[сС](?!\p{L})/gu, 'c').replace(/[°º](?=\p{L})|[°º]\s(?=[cfk](?!\p{L}))/giu, ' ').replace(/[°º]/g, ' deg '))
    .replace(/->|→|=/g, ' = ').replace(/[.,;:?!]/g, ' ').replace(/\s+/g, ' ').trim();
}
const list = (s: string): string[] => s.split(',').map(clean).filter(Boolean);

export function unitWords(t: Translate = (x) => x): UnitWords {
  const own = (key: string) => { const v = t(key); return v === key ? [] : list(v); };
  const units = new Map<string, [string, string][]>();
  const add = (word: string, category: string, unit: string) => {
    const all = units.get(word);
    if (!all) units.set(word, [[category, unit]]);
    else if (!all.some(([c, u]) => c === category && u === unit)) all.push([category, unit]);
  };
  for (const [category, ids] of Object.entries(COMMON_UNITS)) for (const id of ids) for (const w of own(unitKey(id))) add(w, category, id);
  for (const c of CATEGORIES) {
    for (const u of c.units) if (!left(c.id, u.id)) for (const w of [clean(u.id), ...list(ENGLISH[c.id]?.[u.id] ?? '')]) add(w, c.id, u.id);
  }
  const degree = new Set([...list(ENGLISH_DEGREE), ...own(DEGREE_KEY)]);
  for (const w of degree) add(w, 'angle', 'deg');
  return { units, degree, join: new Set([...list(ENGLISH_JOIN), ...own(JOIN_KEY)]) };
}

/** What groups the digits of a large number. The other sign is then the decimal one; without an entry both are. */
const GROUPING: Readonly<Record<string, string>> = { en: ',', de: '.', es: '.', it: '.', pt: '.', tr: '.' };

/** Sign, whole part (digits, or groups of three with spaces), the rest of the number, and what follows. */
const START = /^([-+−–]?)\s?(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)|\d*)((?:[.,]\d+)*)\s*(\D.*)$/su;

/** "1.234,5", "1,234.5", "1 234,5", "1,5" and ".5". "1.000" and "1,000" depend on the language. Null when it is no number. */
function parseAmount(whole: string, rest: string, lang: string): number | null {
  const parts = Array.from(rest.matchAll(/([.,])(\d+)/g), (m) => ({ sign: m[1]!, digits: m[2]! }));
  const digits = whole.replace(/\D/g, '');
  if (!digits && parts.length !== 1) return null;
  const last = parts.at(-1);
  if (!last) return Number(digits);
  const spaced = digits !== whole;
  const groups = parts.slice(0, -1);
  const grouped = (all: typeof parts) => !spaced && /^[1-9]\d{0,2}$/.test(digits) && all.every((p) => p.digits.length === 3 && p.sign === all[0]!.sign);
  if (!groups.length) return grouped(parts) && GROUPING[lang] === last.sign ? Number(digits + last.digits) : Number(`${digits || 0}.${last.digits}`);
  if (!grouped(groups)) return null;
  const front = digits + groups.map((p) => p.digits).join('');
  if (last.sign !== groups[0]!.sign) return Number(`${front}.${last.digits}`);
  return last.digits.length === 3 ? Number(front + last.digits) : null;
}

/** Milliwatts and megabits are not megawatts and megabytes. Everything else may be typed in any case. */
const OTHER = /(?<!\p{L})(?:mW|[KMGT]b)(?!\p{L})/u;

/**
 * Amount, unit, joining word, unit. Without the second unit the usual one is taken. "in" is a joining word and inches, so "10 in in cm" and
 * "10 cm in in" both work. Null when it is anything else, or when both units are the same.
 */
export function parseConversion(text: string, words: UnitWords, lang = 'en'): Conversion | null {
  const m = START.exec(text.slice(0, MAX_LENGTH).trim());
  if (!m || OTHER.test(m[4]!)) return null;
  const size = parseAmount(m[2]!, m[3]!, lang);
  if (size === null) return null;
  const amount = /[-−–]/.test(m[1]!) && size !== 0 ? -size : size;
  const w = clean(m[4]!).split(' ');
  const phrase = (from: number, to: number) => w.slice(from, to).join(' ');
  for (let i = 1; i < w.length; i++) for (let j = i + 1; j <= w.length; j++) {
    if (!words.join.has(phrase(i, j))) continue;
    const from = words.units.get(phrase(0, i));
    if (!from) continue;
    // Still typing: "10 km in".
    if (j === w.length) return alone(phrase(0, i), amount, words);
    const to = words.units.get(phrase(j, w.length));
    for (const [category, a] of from) for (const [other, b] of to ?? []) if (category === other && a !== b) return { category, amount, from: a, to: b };
    // "20 degrees in Fahrenheit": the other scale is meant.
    const scale = (all: typeof from | undefined) => all?.find(([c]) => c === 'temp')?.[1];
    const [a, b] = [scale(from), scale(to)];
    if (b && words.degree.has(phrase(0, i))) return { category: 'temp', amount, from: otherScale(b), to: b };
    if (a && words.degree.has(phrase(j, w.length))) return { category: 'temp', amount, from: a, to: otherScale(a) };
  }
  return alone(phrase(0, w.length), amount, words);
}

const otherScale = (id: string) => (id === 'C' ? 'F' : 'C');

function alone(word: string, amount: number, words: UnitWords): Conversion | null {
  const first = NOT_ALONE.has(word) || words.degree.has(word) ? undefined : words.units.get(word)?.[0];
  if (!first) return null;
  const [category, from] = first;
  return { category, amount, from, to: usualTarget(CATEGORIES.find((c) => c.id === category)!, from) };
}

/** "10 km = 6.213711922 mi", with the numbers as the converter shows them, or the converter's message when there is no result. */
export function answerText(c: Conversion, t: Translate = (x) => x): string {
  const name = (id: string) => SYMBOLS[id] ?? t(CATEGORIES.find((x) => x.id === c.category)!.units.find((u) => u.id === id)!.label);
  const side = (n: number, id: string) => `${formatNumber(n)}${id === 'deg' ? '' : ' '}${name(id)}`;
  try {
    return `${side(c.amount, c.from)} = ${side(convertUnit(c.category, c.amount, c.from, c.to), c.to)}`;
  } catch (e) {
    return `${side(c.amount, c.from)}: ${t(e instanceof UnitError ? e.message : 'Something went wrong.')}`;
  }
}

/** For the hand-over in memory: fixed names and the number, nothing that was typed. */
export const conversionText = (c: Conversion): string => `${c.category} ${c.amount} ${c.from} ${c.to}`;

/** The conversion in a text of `conversionText`, or null when it is another text. */
export function readConversion(text: string): Conversion | null {
  const [category, n, from, to, ...rest] = text.split(' ');
  const units = CATEGORIES.find((c) => c.id === category)?.units;
  const amount = Number(n);
  return units && n && !rest.length && Number.isFinite(amount) && units.some((u) => u.id === from) && units.some((u) => u.id === to) ? { category: category!, amount, from: from!, to: to! } : null;
}
