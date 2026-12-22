import { beforeAll, describe, expect, it } from 'vitest';
import { HELP } from '../../core/help/help-data';
import { ERR } from './python-engine';
import { EXAMPLES } from './python-examples';
import { TIME_LIMITS } from '../../core/sandbox/time-limit';

// The page passes these texts to i18n.t as variables, so the general dictionary test (which reads literals) cannot see them.
type Fs = { readFileSync(p: string, enc?: string): any; readdirSync(p: string): any };
let fs: Fs;
const CODES = ['pl', 'uk', 'de', 'es', 'fr', 'pt', 'it', 'tr'];
const DIR = 'src/app/core/i18n/lang';

beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
});

function keysOf(code: string): Set<string> {
  const all = new Set<string>();
  const files = [...(fs.readdirSync(`${DIR}/${code}/tools`) as string[]).map((f) => `${DIR}/${code}/tools/${f}`), `${DIR}/${code}/privacy.ts`];
  for (const f of files) {
    for (const x of (fs.readFileSync(f, 'utf8') as string).matchAll(/^ {2}(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"): /gm)) all.add((x[1] ?? x[2]).replace(/\\(['"\\])/g, '$1'));
  }
  return all;
}

describe('Python sandbox texts in every language', () => {
  const needed = (): string[] => [
    'Python sandbox',
    ...EXAMPLES.map((e) => e.title),
    ...TIME_LIMITS.map((l) => l.label),
    ...Object.values(ERR),
    'The Python runtime could not be loaded.',
    '{n} s',
    '{n} files in /out were not handed back (size limits, or a name that cannot be read).',
    'The input text is longer than 100,000 characters.',
    ...(HELP['python']?.steps ?? []),
    'Nothing you write in the Python sandbox is saved. The code, the input and the output stay in that tab and are gone when you close it or leave the page.',
  ];

  it('knows its help steps', () => {
    expect(HELP['python']?.steps).toHaveLength(3);
  });

  it('tells how to leave the code editor in the help of both tools that use it', () => {
    expect(HELP['python']?.steps[1]).toContain('Tab indents; press Esc, then Tab');
    expect(HELP['sqlite']?.steps[1]).toContain('Tab indents; press Esc, then Tab');
  });

  it('no longer says that Tab moves on in the Python editor (the old hint is gone from the page and every dictionary)', () => {
    const old = 'Tab moves to the next control; it does not insert a tab.';
    expect(fs.readFileSync('src/app/tools/python/python-page.html', 'utf8') as string).not.toContain(old);
    for (const code of CODES) expect(fs.readFileSync(`${DIR}/${code}/tools/python.ts`, 'utf8') as string, code).not.toContain(old);
  });

  it('has a translation of each of them in all 8 languages', () => {
    const missing: string[] = [];
    for (const code of CODES) {
      const have = keysOf(code);
      for (const k of needed()) if (!have.has(k)) missing.push(`${code}: ${k}`);
    }
    expect(missing).toEqual([]);
  });

  it('uses the language\'s own unit for seconds and a clean imperative for Run in Ukrainian', () => {
    const unit = (code: string) => /'\{n\} s': '([^']*)'/.exec(fs.readFileSync(`${DIR}/${code}/tools/python.ts`, 'utf8') as string)?.[1];
    expect(unit('uk')).toBe('{n} с');
    expect(unit('tr')).toBe('{n} sn');
    for (const code of ['de', 'es', 'fr', 'it', 'pl', 'pt']) expect(unit(code), code).toBe('{n} s');
    const gen = fs.readFileSync(`${DIR}/uk/tools/gen.ts`, 'utf8') as string;
    expect(gen).toContain("'Run': 'Запустити'");
    expect(fs.readFileSync(`${DIR}/uk/tools/python.ts`, 'utf8') as string).not.toContain('Запускати');
  });

  it('has the seo name and description in all 8 languages', () => {
    for (const code of CODES) {
      const d = JSON.parse(fs.readFileSync(`src/app/core/seo/lang/${code}.json`, 'utf8')) as { tools: Record<string, { name: string; description: string }> };
      expect(d.tools['python']?.name, code).toBeTruthy();
      expect(d.tools['python']?.description.length, code).toBeGreaterThan(40);
    }
  });
});
