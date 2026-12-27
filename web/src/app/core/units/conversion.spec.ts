import { describe, expect, it } from 'vitest';
import { LANGS, Lang } from '../i18n/i18n';
import { DICTS } from '../i18n/test-dicts';
import { COMMON_UNITS, JOIN_KEY, answerText, conversionText, parseConversion, readConversion, unitKey, unitWords } from './conversion';
import { CATEGORIES, convertUnit, formatNumber, parseQuantity } from './units';

const t = (lang: Lang) => (x: string) => DICTS[lang]?.[x] ?? x;
const all = Object.fromEntries(LANGS.map((l) => [l.id, unitWords(t(l.id))]));
const parse = (text: string, lang: Lang = 'en') => parseConversion(text, all[lang], lang);
/** "amount from to", or null. */
const short = (text: string, lang: Lang = 'en') => { const c = parse(text, lang); return c && `${c.amount} ${c.from} ${c.to}`; };
const answer = (text: string, lang: Lang = 'en') => { const c = parse(text, lang); return c && answerText(c, t(lang)); };

describe('parseConversion', () => {
  it.each([
    ['10 km in miles', '10 km mi'], ['10km to mi', '10 km mi'], ['10 KM = miles', '10 km mi'], ['10 km -> mi', '10 km mi'], ['10 km is how many miles?', '10 km mi'], ['  5 feet into metres ', '5 ft m'],
    ['72 °F in °C', '72 F C'], ['72°f to celsius', '72 F C'], ['-40 degrees celsius to fahrenheit', '-40 C F'], ['−5 °C in K', '-5 C K'], ['20 ° C in F', '20 C F'], ['20 °Celsius in °F', '20 C F'],
    ['3 fl. oz to ml', '3 floz ml'], ['2 sq ft in m²', '2 ft2 m2'], ['2 m^2 in sq. ft', '2 m2 ft2'], ['60 mph in km/h', '60 mph kmh'], ['100 kilometers per hour in miles per hour', '100 kmh mph'],
    ['500 ms in s', '500 ms s'], ['2 GiB in MB', '2 GiB MB'], ['90° in rad', '90 deg rad'], ['5 MW in kW', '5 MW kW'], ['.5 in to cm', '0.5 in cm'], ['300 k in c', '300 K C'],
  ])('%s', (text, want) => expect(short(text)).toBe(want));

  it('takes "in" as the joining word and as inches', () => {
    expect(short('10 in to cm')).toBe('10 in cm');
    expect(short('10 cm in in')).toBe('10 cm in');
    expect(short('10 in in cm')).toBe('10 in cm');
    expect(short('10 in')).toBe('10 in cm');
    expect(short('10 in in')).toBe('10 in cm');
    expect(short('10 sq in in cm2')).toBe('10 in2 cm2');
  });

  it('takes the usual unit when there is no second one, also while it is being typed', () => {
    for (const q of ['10 km', '10 km in', '10 km to ']) expect(short(q), q).toBe('10 km mi');
    expect(short('10 km in mil')).toBeNull();
    for (const q of ['5 km', '12.5kg', '72 °F', '100 MB', '60 mph', '2 hr', '5 ms', '7 oz']) expect(parse(q), q).toEqual(parseQuantity(q));
  });

  it.each(['', '10', 'km', 'km 10', '10 apples', '10 kmm in miles', '10 km in milse', '10 km in kg', '10 km in km', '10 km miles', 'mp3 to wav', '3gp to mp4', '4k', '3d', '5 mW in W', '100 Mb in MB', '10-20 km', '10 2 km', '1,2,3 km', '1.5.5 km', '- km', '. km', '10 m/s in km/h', '20 degrees', '20°', '20 degrees in km'])('gives nothing for "%s"', (q) => expect(parse(q)).toBeNull());

  it('stays quick with long and odd texts', () => {
    const from = performance.now();
    for (const q of ['1' + ' 000'.repeat(5000) + ' x', '1' + ',000'.repeat(5000), '10 ' + 'in '.repeat(5000), '9'.repeat(400) + ' km in mi']) parse(q);
    expect(performance.now() - from).toBeLessThan(200);
  });
});

describe('numbers', () => {
  it('"1.000 km" is 1,000 km in German, Spanish, Italian, Portuguese and Turkish', () => {
    for (const l of LANGS) expect(parse('1.000 km', l.id)?.amount, l.id).toBe(['de', 'es', 'it', 'pt', 'tr'].includes(l.id) ? 1000 : 1);
  });
  it('"1,000 km" is 1,000 km in English only', () => {
    for (const l of LANGS) expect(parse('1,000 km', l.id)?.amount, l.id).toBe(l.id === 'en' ? 1000 : 1);
  });
  it('everything else means the same in every language', () => {
    for (const l of LANGS) for (const [q, n] of [['1,5', 1.5], ['1.5', 1.5], ['0.500', 0.5], ['0,500', 0.5], ['1.234,5', 1234.5], ['1,234.5', 1234.5], ['1,234,567', 1234567], ['1.234.567', 1234567], ['1 000', 1000], ['1\u00a0234\u202f567,25', 1234567.25], ['1234.567', 1234.567]] as const)
      expect(parse(`${q} km`, l.id)?.amount, `${l.id} ${q}`).toBe(n);
  });
});

describe('answerText', () => {
  it('shows the amount it understood and what the converter shows', () => {
    expect(answer('10 km in miles')).toBe('10 km = 6.213711922 mi');
    expect(answer('1.000 km', 'de')).toBe('1000 km = 621.3711922 mi');
    expect(answer('72 °F')).toBe('72 °F = 22.22222222 °C');
    expect(answer('180° in rad')).toBe('180° = 3.141592654 rad');
  });
  it('uses the full name where a unit has no symbol everybody knows, in the language shown', () => {
    expect(answer('2 cups in ml')).toBe('2 Cups (US) = 473.176473 mL');
    expect(answer('2 Wochen in Tage', 'de')).toBe('2 Wochen = 14 Tage');
  });
  it('has the message of the converter below absolute zero', () => {
    expect(answer('-300 °C in F')).toBe('-300 °C: That is below absolute zero.');
    expect(answer('-300 °C in F', 'de')).toBe(`-300 °C: ${DICTS.de!['That is below absolute zero.']}`);
  });
});

describe('unit words', () => {
  it.each(LANGS.map((l) => l.id))('%s: every word finds its unit on both sides of every joining word', (lang) => {
    const words = (key: string) => (t(lang)(key) === key ? [] : t(lang)(key).split(',').map((w) => w.trim()));
    const joins = lang === 'en' ? ['in', 'to'] : words(JOIN_KEY);
    expect(joins.length).toBeGreaterThan(1);
    for (const [category, ids] of Object.entries(COMMON_UNITS)) for (const id of ids) {
      const c = CATEGORIES.find((x) => x.id === category)!;
      const other = c.units.find((u) => u.id !== id && ids.includes(u.id))!.id;
      if (lang !== 'en') expect(words(unitKey(id)).length, `${lang} ${id}`).toBeGreaterThan(0);
      for (const w of [id, ...words(unitKey(id))]) for (const join of joins) {
        const label = `7 ${w} ${join} ${other}`;
        // "7 in in m": a word can be both, and "7 c in s" is no temperature.
        expect(short(label, lang), label).toBe(`7 ${id} ${other}`);
        expect(short(`7 ${other} ${join} ${w.toLocaleUpperCase(lang)}`, lang), label).toBe(`7 ${other} ${id}`);
        expect(answer(label, lang)).toContain(formatNumber(convertUnit(category, 7, id, other)));
      }
    }
  });
  it('no word stands for two units of one language', () => {
    for (const l of LANGS) for (const [word, places] of all[l.id].units) if (places.length > 1) expect([`${l.id} ${word}`, places.map(([c]) => c)]).toEqual(['pl cal', ['length', 'energy']]);
  });
  it.each([['en', '20 degrees in'], ['de', '20 Grad in'], ['es', '20 grados en'], ['fr', '20 degrés en'], ['it', '20 gradi in'], ['pl', '20 stopni w'], ['pt', '20 graus em'], ['tr', '20 derece kaç'], ['uk', '20 градусів у']] as const)('%s: "%s" and a temperature scale means the other scale', (lang, text) => {
    expect(short(`${text} Fahrenheit`, lang)).toBe('20 C F');
    expect(short(`${text} °F`, lang)).toBe('20 C F');
    expect(short(`${text} Celsius`, lang)).toBe('20 F C');
    expect(short(`${text} K`, lang)).toBe('20 C K');
    expect(short(`${text} rad`, lang)).toBe('20 deg rad');
  });
  it('the degree word works as the target too', () => expect(short('68 °F in Grad', 'de')).toBe('68 F C'));
  it.each([['de', '10 km in Meilen', '10 km mi'], ['de', '5 Zoll in cm', '5 in cm'], ['es', '10 kilómetros en millas', '10 km mi'], ['fr', '10 kilomètres en miles', '10 km mi'], ['it', '10 km in miglia', '10 km mi'], ['pl', '10 km w milach', '10 km mi'], ['pl', '5 cali na cm', '5 in cm'], ['pl', '5 cal in kcal', '5 cal kcal'], ['pt', '10 km em milhas', '10 km mi'], ['tr', '10 km kaç mil', '10 km mi'], ['tr', '10 İNÇ KAÇ CM', '10 in cm'], ['uk', '10 км у милях', '10 km mi'], ['uk', '20 °С в °F', '20 C F'], ['uk', '20 цельсіїв у фаренгейтах', '20 C F'], ['uk', '70 фаренгейтів у цельсіях', '70 F C'], ['uk', '20 градусів за Цельсієм у фаренгейти', '20 C F'], ['uk', '30 с у хв', '30 s min'], ['uk', '90 км/год у mph', '90 kmh mph'], ['de', '10 miles to km', '10 mi km']] as const)('%s: %s', (lang, text, want) => expect(short(text, lang)).toBe(want));
});

describe('hand-over text', () => {
  it('has fixed names and the number, and is read back only when it is right', () => {
    for (const q of ['10 km in miles', '-3,5 °C in K', '1.5 GiB in MB', '1e3', '123456789012345678901234 km in mi']) {
      const c = parse(q);
      if (c) expect(readConversion(conversionText(c)), q).toEqual(c);
    }
    expect(conversionText(parse('10 km in miles')!)).toBe('length 10 km mi');
    for (const s of ['', '5 km', 'length', 'length x km mi', 'length 10 km zz', 'length 10 km mi more', 'zz 10 km mi', 'length  km mi', '__proto__ 1 a b']) expect(readConversion(s), s).toBeNull();
  });
});
