import { dict as de } from './lang/de';
import { dict as pl } from './lang/pl';
import { dict as ru } from './lang/ru';
import { dict as es } from './lang/es';
import { dict as fr } from './lang/fr';
import { dict as pt } from './lang/pt';
import { dict as it } from './lang/it';
import { dict as tr } from './lang/tr';
import { dict as uk } from './lang/uk';
import type { Lang } from './i18n';

/** The language texts, loaded directly for tests. The app loads each one lazily. */
export const DICTS: Readonly<Record<Lang, Readonly<Record<string, string>> | undefined>> = { en: undefined, pl, uk, de, ru, es, fr, pt, it, tr };
