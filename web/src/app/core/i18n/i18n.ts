/** Languages the interface can be shown in. `en` is the source text and the fallback. */
export type Lang = 'en' | 'pl' | 'uk' | 'de' | 'es' | 'fr' | 'pt' | 'it' | 'tr';
export const LANGS: readonly { id: Lang; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'pl', name: 'Polski' },
  { id: 'uk', name: 'Українська' },
  { id: 'de', name: 'Deutsch' },
  { id: 'es', name: 'Español' },
  { id: 'fr', name: 'Français' },
  { id: 'pt', name: 'Português (Brasil)' },
  { id: 'it', name: 'Italiano' },
  { id: 'tr', name: 'Türkçe' },
];
export const LANG_KEY = 'morph.lang';
/** Set to LANG_OFFER_CLOSED when the visitor closed the bar that offers their browser's language. */
export const LANG_OFFER_KEY = 'morph.lang-offer';
export const LANG_OFFER_CLOSED = 'closed';

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && LANGS.some((l) => l.id === v);
}

/** What is remembered in this browser; the session copy counts when permanent storage is blocked. */
export function readChoice(key: string): string | null {
  for (const store of [() => localStorage, () => sessionStorage]) {
    try {
      const v = store().getItem(key);
      if (v !== null) return v;
    } catch { /* blocked storage */ }
  }
  return null;
}

/** The visitor's languages, most wanted first. Only compared here on the device. */
export function browserLangs(nav: Pick<Navigator, 'language' | 'languages'> | undefined): readonly string[] {
  return nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : [];
}

/** The browser languages to go by without asking: in the installed app, unless the visitor closed the offer of another language. On the web none. */
export function followLangs(installed: boolean, closed: boolean, browser: readonly string[]): readonly string[] {
  return installed && !closed ? browser : [];
}

/** The first browser language we have, or null. "ua" and "uk" both mean Ukrainian. */
function matchLang(browser: readonly string[]): Lang | null {
  for (const b of browser) {
    const base = b.toLowerCase().split('-')[0];
    const id = base === 'ua' ? 'uk' : base;
    if (isLang(id)) return id;
  }
  return null;
}

/** The stored choice if valid, else the first browser language we have, else English. */
export function pickLang(stored: string | null, browser: readonly string[]): Lang {
  return isLang(stored) ? stored : matchLang(browser) ?? 'en';
}

/** Looks the text up; an unknown text or language gives the English text. `{name}` placeholders are filled from `params`. */
export function translate(dict: Readonly<Record<string, string>> | undefined, text: string, params?: Readonly<Record<string, string | number>>): string {
  const out = dict && Object.prototype.hasOwnProperty.call(dict, text) ? dict[text]! : text;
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
    out.push({ text: m[1]!, link: true });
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

/**
 * Where to send someone who opens an unprefixed address: to the language they chose. Null stays on English.
 * `follow` holds browser languages to go by without a choice; only the installed app has any (`followLangs`).
 * On the web a browser language never moves anyone, because search engines advise against it: `langOffer` offers it instead.
 */
export function langRedirect(pathname: string, stored: string | null, follow: readonly string[] = []): string | null {
  if (langFromPath(pathname)) return null;
  // Files opened with the installed app arrive with the launch of this very address; moving elsewhere would lose them.
  if (stripLang(pathname) === '/open') return null;
  const lang = pickLang(stored, follow);
  return lang === 'en' ? null : withLang(pathname, lang);
}

/** The browser's language, when it is worth offering: we have it, it is not the one shown, and the visitor has neither chosen a language nor closed the offer. */
export function langOffer(pathname: string, shown: Lang, stored: string | null, closed: boolean, browser: readonly string[]): Lang | null {
  // The Open page already follows the browser's language, and changing its address would lose the files or text it holds.
  if (isLang(stored) || closed || stripLang(pathname) === '/open') return null;
  const lang = matchLang(browser);
  return lang === shown ? null : lang;
}
