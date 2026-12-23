import { beforeAll, describe, expect, it } from 'vitest';
import { HELP } from '../help/help-data';
import { TOOLS } from '../tools/tool-registry';
import { DICTS } from './test-dicts';

// The tests run from web/. node:fs is loaded dynamically so the browser tsconfig needs no node types.
type Fs = { readFileSync(p: string, enc?: string): any; readdirSync(p: string): any };
let fs: Fs;
const read = (p: string) => fs.readFileSync(p, 'utf8') as string;
const LANG_DIR = 'src/app/core/i18n/lang';
const CODES = ['pl', 'uk', 'de', 'es', 'fr', 'pt', 'it', 'tr'];

// German addresses the reader as "Sie". Pronouns give away almost every "du" sentence; an imperative
// has none ("Wähle eine Datei"), so those are listed. Words that are also nouns ("Suche", "Teile") are not.
const DU_FORMS =
  /(?<![\p{L}\p{N}_])(du|dich|dir|dein(e|em|en|er|es|s)?|euch|euer|eure[mnrs]?|aktiviere|ändere|beginne|behalte|bearbeite|bestätige|bestimme|drücke|entferne|entscheide|erstelle|formatiere|füge|gehe|gib|halte|klicke|kopiere|korrigiere|lade|lass|lege|lies|male(?= mit)|markiere|nimm|nutze|öffne|packe|passe|platziere|probiere?|prüfe|schau|schließe|schreibe|scrolle|setze|sieh|speichere|starte|tippe|transkribiere|verdecke|vergleiche(?! und Suchen)|verschiebe|versuche?(?= (es|ein|eine|einen)\b)|benutze|ersetze|fülle|führe|installiere|leg|lösche|schick|sende|stelle(?= (es|sie)\b)|warte|verwende|wähle|wandle|wechsle|zeichne|ziehe?)(?![\p{L}\p{N}_])/iu;
// The unit GiB is not the imperative "Gib".
const usesDu = (text: string) => DU_FORMS.test(text.replace(/\bGiB\b/g, ''));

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

  // These reach i18n.t through a variable, so the literal check above cannot see them.
  it('contain every tool name, home card description and help step, translated', () => {
    const missing: string[] = [];
    const texts = [...TOOLS.map((t) => t.description), ...Object.values(HELP).flatMap((h) => h.steps)];
    for (const code of CODES) {
      const all = new Map<string, string>();
      for (const f of files(code)) for (const [k, v] of entries(f)) all.set(k, v);
      for (const t of TOOLS) if (!all.get(t.name)) missing.push(`${code} name: ${t.name}`);
      for (const k of texts) if (!all.get(k) || all.get(k) === k) missing.push(`${code}: ${k}`);
    }
    expect(missing).toEqual([]);
  });

  it('keep no home card description that the registry no longer has', () => {
    const live = new Set(TOOLS.map((t) => t.description));
    for (const code of CODES) expect([...entries(`${LANG_DIR}/${code}/tools/cards.ts`).keys()].filter((k) => !live.has(k)), code).toEqual([]);
  });

  it('address the reader as "Sie" in every German text, pages and search results', () => {
    const texts = (node: unknown): string[] => (typeof node === 'string' ? [node] : Object.values(node as object).flatMap(texts));
    const all = [...texts(DICTS.de), ...texts(JSON.parse(read('src/app/core/seo/lang/de.json')))];
    expect(all.length).toBeGreaterThan(1000);
    expect(all.filter(usesDu)).toEqual([]);
  });

  it('tell a "du" form from words that only look like one', () => {
    for (const v of ['Du bist offline.', 'Auf deinem Gerät', 'Wähle eine Datei.', 'Laden Sie sie und öffne sie.', 'Gib einen Namen ein.']) expect(usesDu(v), v).toBe(true);
    for (const v of ['Deinstallieren', 'Wählen Sie ein Produkt.', 'Siehe Datenschutz', 'Dunkel', 'Direkt zu', 'die Suche', 'Gibibytes (GiB)', 'Ein Klick.', 'Tipp ausblenden']) expect(usesDu(v), v).toBe(false);
  });
});
