import { describe, expect, it } from 'vitest';
import { LANGS, Lang } from '../i18n/i18n';
import { DICTS } from '../i18n/test-dicts';
import { closestQuery, pageTexts } from '../palette/palette-items';
import { correct, mistakes, vocabulary } from './correct';
import { buildIndex, find, indexTexts } from './search';
import { PHRASES } from './test-phrases';

const make = (lang: Lang) => {
  const t = (x: string) => DICTS[lang]?.[x] ?? x;
  const index = buildIndex(t);
  const known = vocabulary([...indexTexts(t), ...pageTexts(t)]);
  return { index, known, fix: (q: string) => closestQuery(index, () => known, q) };
};
const all = new Map(LANGS.map((l) => [l.id, make(l.id)] as const));
const fix = (q: string, lang: Lang = 'en') => all.get(lang)!.fix(q);

describe('mistakes', () => {
  it.each([
    ['notes', 'notes', 0], ['ntoes', 'notes', 1], ['nots', 'notes', 1], ['nootes', 'notes', 1], ['nodes', 'notes', 1], ['speach', 'speech', 1],
    ['ntose', 'notes', 2], ['abc', 'xyz', 3], ['a', 'abcdef', 3],
  ])('%s and %s: %i', (a, b, n) => expect(mistakes(a, b, 2)).toBe(n));
});

describe('typing mistakes', () => {
  it.each([
    ['en', 'ntoes', 'notes'], ['en', 'speach to text', 'speech to text'], ['en', 'Cmopress PDF', 'compress PDF'], ['en', 'josn', 'json'], ['en', 'vieo', 'video'], ['en', 'trnascribe', 'transcribe'],
    ['de', 'vekleinern', 'verkleinern'], ['pl', 'skmopresować', 'skompresować'], ['uk', 'обєднтаи pdf', 'об’єднати pdf'], ['uk', 'зобаження', 'зображення'],
  ] as const)('%s: "%s" is searched as "%s"', (lang, typed, meant) => expect(fix(typed, lang)).toBe(meant));

  it.each(['notes', 'theme', 'mat', 'pfd', 'nte', 'zzzzqqq', 'xnotes', 'shortcuts', 'offline', 'h264', 'mp44', '', '   ', '!!!', 'x'.repeat(100_000), 'constructor', '<img src=x onerror=alert(1)>'])('"%s" is left alone', (q) => expect(fix(q)).toBeNull());

  it('never touches a query that finds something', () => {
    for (const [lang, phrase] of PHRASES) expect(fix(phrase, lang), phrase).toBeNull();
  });

  it('cuts a long query as the search does', () => expect(correct(`ntoes ${'a '.repeat(500)}`, all.get('en')!.known)!.length).toBeLessThanOrEqual(100));

  it('finds the right result first for nearly every phrase with one mistake, in 9 languages', () => {
    let right = 0, total = 0;
    const wrong: string[] = [];
    for (const [lang, phrase, first] of PHRASES) {
      const words = phrase.split(' ');
      const long = words.reduce((a, b) => (b.length > a.length ? b : a));
      if (long.length < 4) continue;
      const m = Math.floor(long.length / 2);
      const damaged = [long.slice(0, m - 1) + long[m] + long[m - 1] + long.slice(m + 1), long.slice(0, m) + long.slice(m + 1), long.slice(0, m) + long[m] + long.slice(m)];
      const { index } = all.get(lang)!;
      for (const d of new Set(damaged)) {
        if (d === long || d.length < 4) continue; // shorter words are left alone on purpose
        const q = words.map((w) => (w === long ? d : w)).join(' ');
        const r = find(index, fix(q, lang) ?? q, { recent: [], favorites: [] });
        const got = r.jobs[0]?.id ?? `tool:${r.tools[0]?.id}`;
        total++;
        if (got === first) right++;
        else wrong.push(`${lang} ${q} -> ${fix(q, lang)} -> ${got}, not ${first}`);
      }
    }
    expect(total).toBeGreaterThan(900);
    if (right / total < 0.97) throw new Error(`${right} of ${total}\n${wrong.slice(0, 60).join('\n')}`);
  });
});
