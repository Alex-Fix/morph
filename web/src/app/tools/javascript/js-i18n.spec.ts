import { beforeAll, describe, expect, it } from 'vitest';
import { HELP } from '../../core/help/help-data';
import { TIME_LIMITS } from '../../core/sandbox/time-limit';
import { EXAMPLES } from './js-examples';
import { ERR } from './js-model';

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

describe('JavaScript sandbox texts in every language', () => {
  const needed = (): string[] => [
    'JavaScript sandbox',
    ...EXAMPLES.map((e) => e.title),
    ...TIME_LIMITS.map((l) => l.label),
    ...Object.values(ERR),
    '{n} s',
    ...(HELP['javascript']?.steps ?? []),
    'Nothing you write in the JavaScript sandbox is saved. The code, the input and the output stay in that tab and are gone when you close it or leave the page.',
    'The code editor (in the Python, JavaScript and C# sandboxes and the SQLite tool) never saves your code or your queries.',
  ];

  it('knows its help steps, and tells how to leave the editor', () => {
    expect(HELP['javascript']?.steps).toHaveLength(3);
    expect(HELP['javascript']?.steps[1]).toContain('Tab indents; press Esc, then Tab');
  });

  it('has a translation of each of them in all 8 languages', () => {
    const missing: string[] = [];
    for (const code of CODES) {
      const have = keysOf(code);
      for (const k of needed()) if (!have.has(k)) missing.push(`${code}: ${k}`);
    }
    expect(missing).toEqual([]);
  });

  it('no longer has the old code editor line that named only Python and SQLite', () => {
    const old = 'The code editor (in the Python sandbox and the SQLite tool)';
    expect(fs.readFileSync('src/app/pages/privacy/privacy-page.html', 'utf8') as string).not.toContain(old);
    for (const code of CODES) expect(fs.readFileSync(`${DIR}/${code}/privacy.ts`, 'utf8') as string, code).not.toContain(old);
  });

  it('speaks to the visitor as "Sie" in German', () => {
    const de = fs.readFileSync(`${DIR}/de/tools/javascript.ts`, 'utf8') as string;
    expect(de).not.toMatch(/\b(du|dein|deine|deinen|dir|dich)\b/i);
    const seo = JSON.parse(fs.readFileSync('src/app/core/seo/lang/de.json', 'utf8')) as { tools: Record<string, { description: string }> };
    expect(seo.tools['javascript'].description).toContain('Ihrem');
  });

  it('has the seo name and description in all 8 languages', () => {
    for (const code of CODES) {
      const d = JSON.parse(fs.readFileSync(`src/app/core/seo/lang/${code}.json`, 'utf8')) as { tools: Record<string, { name: string; description: string }> };
      expect(d.tools['javascript']?.name, code).toBeTruthy();
      expect(d.tools['javascript']?.description.length, code).toBeGreaterThan(40);
    }
  });
});
