import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { DICTS } from './dictionaries';
import { LANG_KEY, Lang, pickLang, translate } from './i18n';

/** The interface language. Remembered in this browser only (key morph.lang) and never sent anywhere. */
@Injectable({ providedIn: 'root' })
export class I18n {
  private readonly doc = inject(DOCUMENT);
  private readonly _lang = signal<Lang>(this.initial());
  readonly lang = this._lang.asReadonly();

  constructor() {
    this.doc.documentElement.lang = this._lang();
  }

  /** Translate an English text. Reads the language signal, so templates update when it changes. */
  t(text: string, params?: Readonly<Record<string, string | number>>): string {
    return translate(DICTS[this._lang()], text, params);
  }

  set(lang: Lang): void {
    this._lang.set(lang);
    this.doc.documentElement.lang = lang;
    try { localStorage.setItem(LANG_KEY, lang); } catch { /* blocked storage: the choice lasts until the page closes */ }
  }

  private initial(): Lang {
    let stored: string | null = null;
    try { stored = localStorage.getItem(LANG_KEY); } catch { /* blocked */ }
    const nav = this.doc.defaultView?.navigator;
    return pickLang(stored, nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : []);
  }
}
