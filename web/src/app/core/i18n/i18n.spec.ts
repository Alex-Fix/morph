import { describe, expect, it } from 'vitest';
import { TOOLS, GROUPS } from '../tools/tool-registry';
import { DICTS } from './test-dicts';
import { LANGS, baseFor, isLang, langFromPath, langRedirect, pickLang, splitRich, stripLang, translate, withLang } from './i18n';

const langs = LANGS.filter((l) => l.id !== 'en').map((l) => l.id);
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

describe('pickLang', () => {
  it('prefers a valid stored choice', () => {
    expect(pickLang('de', ['pl'])).toBe('de');
    expect(pickLang('xx', ['pl-PL'])).toBe('pl');
  });
  it('follows the browser and maps ua to uk', () => {
    expect(pickLang(null, ['fr', 'uk-UA'])).toBe('uk');
    expect(pickLang(null, ['ua'])).toBe('uk');
    expect(pickLang(null, ['de-AT'])).toBe('de');
  });
  it('falls back to English', () => {
    expect(pickLang(null, [])).toBe('en');
    expect(pickLang(null, ['fr-FR', 'ja'])).toBe('en');
    expect(isLang('__proto__')).toBe(false);
  });
});

describe('translate', () => {
  const d = { Hello: 'Cześć', 'Hi {name}': 'Hej {name}' };
  it('translates, falls back and fills placeholders', () => {
    expect(translate(d, 'Hello')).toBe('Cześć');
    expect(translate(d, 'Missing')).toBe('Missing');
    expect(translate(undefined, 'Hello')).toBe('Hello');
    expect(translate(d, 'Hi {name}', { name: 'Ada' })).toBe('Hej Ada');
    expect(translate(d, 'Hi {name} {x}', { name: 'Ada' })).toBe('Hi Ada {x}');
    expect(translate(d, 'constructor')).toBe('constructor');
  });
});

describe('dictionaries', () => {
  it('have the same keys in every language', () => {
    const base = Object.keys(DICTS.pl!).sort();
    for (const l of langs) expect(Object.keys(DICTS[l]!).sort(), l).toEqual(base);
  });
  it('keep placeholders and are never empty', () => {
    for (const l of langs) for (const [k, v] of Object.entries(DICTS[l]!)) {
      expect(v.trim().length, `${l}: ${k}`).toBeGreaterThan(0);
      expect(placeholders(v), `${l}: ${k}`).toBe(placeholders(k));
    }
  });
  it('translate every tool name and group', () => {
    for (const l of langs) {
      for (const t of TOOLS.filter((x) => x.ready)) expect(DICTS[l]![t.name], `${l}: ${t.name}`).toBeTruthy();
      for (const g of GROUPS) expect(DICTS[l]![g], `${l}: ${g}`).toBeTruthy();
    }
  });
});

describe('splitRich', () => {
  it('marks bracketed words as links', () => {
    expect(splitRich('Use the [feedback form] now.')).toEqual([{ text: 'Use the ', link: false }, { text: 'feedback form', link: true }, { text: ' now.', link: false }]);
    expect(splitRich('plain')).toEqual([{ text: 'plain', link: false }]);
    expect(splitRich('[a][b]').map((p) => p.link)).toEqual([true, true]);
  });
});

describe('language addresses', () => {
  it('reads and strips the prefix', () => {
    expect(langFromPath('/pl/json')).toBe('pl');
    expect(langFromPath('/pl')).toBe('pl');
    expect(langFromPath('/json')).toBeNull();
    expect(langFromPath('/en/json')).toBeNull();
    expect(langFromPath('/plx/json')).toBeNull();
    expect(langFromPath('/__proto__/x')).toBeNull();
    expect(stripLang('/pl/json')).toBe('/json');
    expect(stripLang('/de')).toBe('/');
    expect(stripLang('/json')).toBe('/json');
  });
  it('moves a page to another language', () => {
    expect(withLang('/json', 'pl')).toBe('/pl/json');
    expect(withLang('/', 'de')).toBe('/de/');
    expect(withLang('/pl/json', 'uk')).toBe('/uk/json');
    expect(withLang('/pl/json', 'en')).toBe('/json');
    expect(withLang('/pl/', 'en')).toBe('/');
    expect(baseFor('/uk/csv')).toBe('/uk/');
    expect(baseFor('/csv')).toBe('/');
  });
  it('never produces a protocol-relative address', () => {
    expect(stripLang('/pl//evil.com')).toBe('/evil.com');
    expect(withLang('/pl//evil.com', 'en')).toBe('/evil.com');
    expect(withLang('//evil.com', 'pl')).toBe('/pl/evil.com');
    expect(withLang('/\\evil.com', 'en')).toBe('/evil.com');
    expect(stripLang('')).toBe('/');
  });
  it('leaves /open where it is', () => {
    expect(langRedirect('/open', 'pl', [])).toBeNull();
    expect(langRedirect('/open', null, ['de'])).toBeNull();
  });
  it('redirects only unprefixed addresses to a non-English choice', () => {
    expect(langRedirect('/json', 'pl', [])).toBe('/pl/json');
    expect(langRedirect('/', null, ['de-DE'])).toBe('/de/');
    expect(langRedirect('/json', 'en', ['pl'])).toBeNull();
    expect(langRedirect('/json', null, ['en-US'])).toBeNull();
    expect(langRedirect('/pl/json', 'de', [])).toBeNull();
  });
});
