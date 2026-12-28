import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { LOADERS } from './dictionaries';
import { LANG_KEY, LANG_OFFER_CLOSED, LANG_OFFER_KEY, Lang, RichPart, browserLangs, langFromPath, langOffer, pickLang, readChoice, splitRich, stripLang, translate, withLang } from './i18n';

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

  /** The browser's language, while it is offered to a visitor who is reading another one (`LanguageOffer`). */
  private readonly _offer = signal<Lang | null>(langOffer(this.path(), this._lang(), readChoice(LANG_KEY), !!readChoice(LANG_OFFER_KEY), browserLangs(this.doc.defaultView?.navigator)));
  readonly offer = this._offer.asReadonly();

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
    this._offer.set(null);
    void this.load(lang); // the previous texts stay until the new ones have loaded
    this.keep(LANG_KEY, lang);
  }

  /** Remembers the choice and opens the same page at that language's address (and keeps what is after the path). */
  switchTo(lang: Lang): void {
    this.set(lang);
    const loc = this.doc.defaultView?.location;
    if (!loc || langFromPath(loc.pathname) === (lang === 'en' ? null : lang)) return;
    const target = withLang(loc.pathname, lang);
    if (target.startsWith('/') && !target.startsWith('//')) loc.assign(target + loc.search + loc.hash);
  }

  /** The visitor does not want the offered language; it is not offered again. */
  closeOffer(): void {
    this._offer.set(null);
    this.keep(LANG_OFFER_KEY, LANG_OFFER_CLOSED);
  }

  /** Kept for the next visit; the session copy still counts when permanent storage is blocked. */
  private keep(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* blocked storage */ }
    try { sessionStorage.setItem(key, value); } catch { /* blocked storage */ }
  }

  private path(): string {
    return this.doc.defaultView?.location?.pathname ?? '/';
  }

  /** The language in the address (`/pl/...`); the unprefixed site is English, except /open, which is never moved (see `langRedirect`) and follows the visitor's own language. */
  private initial(): Lang {
    const path = this.path();
    if (langFromPath(path) || stripLang(path) !== '/open') return langFromPath(path) ?? 'en';
    return pickLang(readChoice(LANG_KEY), readChoice(LANG_OFFER_KEY) ? [] : browserLangs(this.doc.defaultView?.navigator));
  }
}
