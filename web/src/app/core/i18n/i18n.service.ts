import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { LOADERS } from './dictionaries';
import { LANG_KEY, Lang, RichPart, langFromPath, pickLang, splitRich, stripLang, translate } from './i18n';

/** The interface language. Remembered in this browser only (key morph.lang) and never sent anywhere. */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly doc = inject(DOCUMENT);
  private readonly _lang = signal<Lang>(this.initial());
  readonly lang = this._lang.asReadonly();
  /** The texts of the current language, once loaded. Until then (and for English) the English text shows. */
  private readonly dict = signal<Readonly<Record<string, string>> | undefined>(undefined);

  /** The language of the texts on screen. It follows `lang` once that language's texts have loaded, so `lang` attributes never claim more than is shown. */
  private readonly _shown = signal<Lang>('en');
  readonly shown = this._shown.asReadonly();

  constructor() {
    void this.load(this._lang());
    // A language file that failed to load (for example while offline) is tried again when the connection returns.
    this.doc.defaultView?.addEventListener('online', () => { if (this._shown() !== this._lang()) void this.load(this._lang()); });
  }

  private async load(lang: Lang): Promise<void> {
    const loader = LOADERS[lang];
    try {
      const d = loader ? await loader() : undefined;
      if (this._lang() !== lang) return;
      this.dict.set(d);
      this._shown.set(lang);
      this.doc.documentElement.lang = lang;
    } catch {
      // The language file could not be loaded (offline before it was cached): keep showing English.
    }
  }

  /** Translate an English text. Reads the language signal, so templates update when it changes. */
  t(text: string, params?: Readonly<Record<string, string | number>>): string {
    return translate(this.dict(), text, params);
  }

  /** Like `t`, but returns parts: words in [brackets] are meant to be shown as a link. */
  rich(text: string): RichPart[] {
    return splitRich(this.t(text));
  }

  set(lang: Lang): void {
    this._lang.set(lang);
    void this.load(lang); // the previous texts stay until the new ones have loaded
    // Kept for the next visit; the session copy still stops a redirect back when permanent storage is blocked.
    try { localStorage.setItem(LANG_KEY, lang); } catch { /* blocked storage */ }
    try { sessionStorage.setItem(LANG_KEY, lang); } catch { /* blocked storage */ }
  }

  /** The language in the address (`/pl/...`); the unprefixed site is English, except /open, which is never moved (see `langRedirect`) and follows the visitor's own language. */
  private initial(): Lang {
    const loc = this.doc.defaultView?.location;
    const fromPath = langFromPath(loc?.pathname ?? '/');
    if (fromPath || !loc || stripLang(loc.pathname) !== '/open') return fromPath ?? 'en';
    let stored: string | null = null;
    try { stored = localStorage.getItem(LANG_KEY) ?? sessionStorage.getItem(LANG_KEY); } catch { /* blocked */ }
    const nav = this.doc.defaultView?.navigator;
    return pickLang(stored, nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : []);
  }
}
