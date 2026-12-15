import type { Lang } from './i18n';

type Dict = Readonly<Record<string, string>>;

/** Loads one language's texts as a separate chunk, only when that language is used. English is the source text, so it has none. */
export const LOADERS: Readonly<Record<Lang, (() => Promise<Dict>) | undefined>> = {
  en: undefined,
  pl: () => import('./lang/pl').then((m) => m.dict),
  uk: () => import('./lang/uk').then((m) => m.dict),
  de: () => import('./lang/de').then((m) => m.dict),
  ru: () => import('./lang/ru').then((m) => m.dict),
  es: () => import('./lang/es').then((m) => m.dict),
  fr: () => import('./lang/fr').then((m) => m.dict),
  pt: () => import('./lang/pt').then((m) => m.dict),
  it: () => import('./lang/it').then((m) => m.dict),
  tr: () => import('./lang/tr').then((m) => m.dict),
};
