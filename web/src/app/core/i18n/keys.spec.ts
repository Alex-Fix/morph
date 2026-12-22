import { beforeAll, describe, expect, it } from 'vitest';

// The tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
type Fs = { readFileSync(p: string, enc?: string): any; readdirSync(p: string): any };
let fs: Fs;
const read = (p: string) => fs.readFileSync(p, 'utf8') as string;
const LANG_DIR = 'src/app/core/i18n/lang';
const CODES = ['pl', 'uk', 'de', 'es', 'fr', 'pt', 'it', 'tr'];

/** English key -> value of one dictionary file (one entry per line). */
function entries(file: string): Map<string, string> {
  const m = new Map<string, string>();
  const q = (s: string | undefined, d: string | undefined) => (s ?? d ?? '').replace(/\\(['"\\])/g, '$1');
  for (const x of read(file).matchAll(/^ {2}(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"): (?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"),$/gm)) m.set(q(x[1], x[2]), q(x[3], x[4]));
  return m;
}
const files = (code: string): string[] => {
  const dir = `${LANG_DIR}/${code}`;
  const top = (fs.readdirSync(dir) as string[]).filter((f) => f.endsWith('.ts') && f !== 'index.ts').map((f) => `${dir}/${f}`);
  const tools = (fs.readdirSync(`${dir}/tools`) as string[]).filter((f) => f.endsWith('.ts')).map((f) => `${dir}/tools/${f}`);
  return [...top, ...tools];
};

beforeAll(async () => {
  const name = 'node:fs';
  fs = (await import(/* @vite-ignore */ name)) as Fs;
});

describe('dictionary files', () => {
  it('never give one English text two different translations (the last file would silently win)', () => {
    for (const code of CODES) {
      const seen = new Map<string, { file: string; value: string }>();
      for (const f of files(code)) {
        for (const [k, v] of entries(f)) {
          const prev = seen.get(k);
          if (prev && prev.value !== v) throw new Error(`${code}: "${k}" is "${prev.value}" in ${prev.file} but "${v}" in ${f}`);
          seen.set(k, { file: f, value: v });
        }
      }
    }
  });

  it('contain every text the pages pass to i18n.t / i18n.rich as a literal', () => {
    const sets = new Map<string, Set<string>>();
    for (const code of CODES) {
      const have = new Set<string>();
      for (const f of files(code)) for (const k of entries(f).keys()) have.add(k);
      sets.set(code, have);
    }
    const missing: string[] = [];
    const check = (p: string) => {
      for (const m of read(p).matchAll(/i18n\.(?:t|rich)\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)) {
        const k = (m[1] ?? m[2]).replace(/\\(['"\\])/g, '$1');
        for (const [code, have] of sets) if (!have.has(k)) missing.push(`${code} ${p}: ${k}`);
      }
    };
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir) as string[]) {
        const p = `${dir}/${e}`;
        if (/\.(html|ts)$/.test(e) && !e.endsWith('.spec.ts')) check(p);
        else if (!e.includes('.')) walk(p);
      }
    };
    for (const d of ['tools', 'pages', 'shared', 'core']) walk(`src/app/${d}`);
    check('src/app/app.html');
    expect(missing).toEqual([]);
  });
});
