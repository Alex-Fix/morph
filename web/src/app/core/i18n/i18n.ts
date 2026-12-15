/** Languages the interface can be shown in. `en` is the source text and the fallback. */
export type Lang = 'en' | 'pl' | 'uk' | 'de' | 'ru' | 'es' | 'fr' | 'pt' | 'it' | 'tr';
export const LANGS: readonly { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'pl', name: 'Polski' },
  { id: 'uk', name: 'Українська' },
  { id: 'de', name: 'Deutsch' },
  { id: 'ru', name: 'Русский' },
  { id: 'es', name: 'Español' },
  { id: 'fr', name: 'Français' },
  { id: 'pt', name: 'Português (Brasil)' },
  { id: 'it', name: 'Italiano' },
  { id: 'tr', name: 'Türkçe' },
];
export const LANG_KEY = 'morph.lang';

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && LANGS.some((l) => l.id === v);
}

/** The stored choice if valid, else the first browser language we have, else English. "ua" and "uk" both mean Ukrainian. */
export function pickLang(stored: string | null, browser: readonly string[]): Lang {
  if (isLang(stored)) return stored;
  for (const b of browser) {
    const base = b.toLowerCase().split('-')[0];
    const id = base === 'ua' ? 'uk' : base;
    if (isLang(id)) return id;
  }
  return 'en';
}

/** Looks the text up; an unknown text or language gives the English text. `{name}` placeholders are filled from `params`. */
export function translate(dict: Readonly<Record<string, string>> | undefined, text: string, params?: Readonly<Record<string, string | number>>): string {
  const out = dict && Object.prototype.hasOwnProperty.call(dict, text) ? dict[text] : text;
  return params ? out.replace(/\{(\w+)\}/g, (m, k: string) => (Object.prototype.hasOwnProperty.call(params, k) ? String(params[k]) : m)) : out;
}

export interface RichPart { text: string; link: boolean }

/** Splits a text with [bracketed] words into plain and link parts, so a translation can move a link inside a sentence. */
export function splitRich(text: string): RichPart[] {
  const out: RichPart[] = [];
  const re = /\[([^\]]+)\]/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), link: false });
    out.push({ text: m[1], link: true });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last), link: false });
  return out;
}

/** The language a path is under (`/pl/json` is Polish), or null for the unprefixed English site. */
export function langFromPath(pathname: string): Lang | null {
  const seg = pathname.split('/')[1] ?? '';
  return seg !== 'en' && isLang(seg) ? seg : null;
}

/** The path without its language prefix: `/pl/json` -> `/json`, `/pl` -> `/`. */
export function stripLang(pathname: string): string {
  const l = langFromPath(pathname);
  const rest = l ? pathname.slice(l.length + 1) : pathname;
  // One leading slash only: "//host" would be read as another site when used as an address.
  return '/' + rest.replace(/^[\\/]+/, '');
}

/** The same page in another language: English has no prefix. */
export function withLang(pathname: string, lang: Lang): string {
  const bare = stripLang(pathname);
  if (lang === 'en') return bare;
  return bare === '/' ? `/${lang}/` : `/${lang}${bare}`;
}

/** The base path the router works under: `/pl/` for Polish pages, `/` otherwise. */
export function baseFor(pathname: string): string {
  const l = langFromPath(pathname);
  return l ? `/${l}/` : '/';
}

/** Where to send a first-time visitor on an unprefixed address: the stored choice, else the browser language. Null stays on English. */
export function langRedirect(pathname: string, stored: string | null, browser: readonly string[]): string | null {
  if (langFromPath(pathname)) return null;
  // Files opened with the installed app arrive with the launch of this very address; moving elsewhere would lose them.
  if (stripLang(pathname) === '/open') return null;
  const lang = pickLang(stored, browser);
  return lang === 'en' ? null : withLang(pathname, lang);
}
