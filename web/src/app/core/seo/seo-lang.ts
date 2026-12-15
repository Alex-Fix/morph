import type { Lang } from '../i18n/i18n';

/** The translated titles, descriptions and tool texts of one language. The same files feed the static pages (scripts/seo.mjs). */
export interface SeoLangData {
  htmlLang: string;
  ogLocale: string;
  titleSuffix: string;
  tail: string;
  pages: Record<string, { title: string; description: string }>;
  ui: { allTools: string; privacy: string; runs: string; tools: string };
  tools: Record<string, { name: string; description: string }>;
}

const cache = new Map<Lang, Promise<SeoLangData | undefined>>();

const LOADERS: Partial<Record<Lang, () => Promise<{ default: SeoLangData }>>> = {
  pl: () => import('./lang/pl.json'),
  uk: () => import('./lang/uk.json'),
  de: () => import('./lang/de.json'),
  ru: () => import('./lang/ru.json'),
  es: () => import('./lang/es.json'),
  fr: () => import('./lang/fr.json'),
  pt: () => import('./lang/pt.json'),
  it: () => import('./lang/it.json'),
  tr: () => import('./lang/tr.json'),
};

/** Loads a language's SEO texts once, on demand. English has none (its text is in seo-text.ts). */
export function loadSeoLang(lang: Lang): Promise<SeoLangData | undefined> {
  const loader = LOADERS[lang];
  if (!loader) return Promise.resolve(undefined);
  let p = cache.get(lang);
  if (!p) {
    p = loader().then((m) => m.default, () => { cache.delete(lang); return undefined; });
    cache.set(lang, p);
  }
  return p;
}
