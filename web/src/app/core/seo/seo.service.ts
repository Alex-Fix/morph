import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { filter } from 'rxjs';
import { LANGS } from '../i18n/i18n';
import { I18n } from '../i18n/i18n.service';
import { toolIdFromUrl } from '../tools/tool-prefs';
import { TOOLS } from '../tools/tool-registry';
import { loadSeoLang, SeoLangData } from './seo-lang';
import { HOME_DESCRIPTION, HOME_TITLE, LICENCES_DESCRIPTION, LICENCES_TITLE, FEEDBACK_DESCRIPTION, FEEDBACK_TITLE, GUIDE_DESCRIPTION, GUIDE_TITLE, OFFLINE_DESCRIPTION, OFFLINE_TITLE, SHORTCUTS_DESCRIPTION, SHORTCUTS_TITLE, PRIVACY_DESCRIPTION, PRIVACY_TITLE, seoDescription, seoTitle } from './seo-text';

export interface PageMeta { title: string; description: string }

export function pageMeta(url: string, data?: SeoLangData): PageMeta {
  const id = toolIdFromUrl(url);
  const page = (kind: string, title: string, description: string): PageMeta => (data?.pages[kind] ? { title: data.pages[kind].title, description: data.pages[kind].description } : { title, description });
  if (id === 'privacy') return page('privacy', PRIVACY_TITLE, PRIVACY_DESCRIPTION);
  if (id === 'feedback') return page('feedback', FEEDBACK_TITLE, FEEDBACK_DESCRIPTION);
  if (id === 'offline') return page('offline', OFFLINE_TITLE, OFFLINE_DESCRIPTION);
  if (id === 'shortcuts') return page('shortcuts', SHORTCUTS_TITLE, SHORTCUTS_DESCRIPTION);
  if (id === 'licences') return page('licences', LICENCES_TITLE, LICENCES_DESCRIPTION);
  if (id === 'guide') return page('guide', GUIDE_TITLE, GUIDE_DESCRIPTION);
  const tool = TOOLS.find((t) => t.id === id && t.ready);
  if (tool && data?.tools[tool.id]) {
    const t = data.tools[tool.id];
    return { title: `${t.name} ${data.titleSuffix} | Morph`, description: t.description.length + data.tail.length <= 160 ? t.description + data.tail : t.description };
  }
  return tool ? { title: seoTitle(tool.name), description: seoDescription(tool.description) } : page('home', HOME_TITLE, HOME_DESCRIPTION);
}

/** Sets the browser tab title from the same wording the static pages use, instead of per-route strings. */
@Injectable({ providedIn: 'root' })
export class SeoTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly i18n = inject(I18n);
  override updateTitle(snapshot: RouterStateSnapshot): void {
    const url = snapshot.url;
    void loadSeoLang(this.i18n.lang()).then((d) => this.title.setTitle(pageMeta(url, d).title));
  }
}

/**
 * Keeps the title and share/search tags right while people move around the app, so crawlers that run
 * JavaScript and link previews see the same text as the static pages. The canonical origin comes from the
 * static page (written at build time from SITE_URL); without one, no canonical or URL tags are set.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly router = inject(Router);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);
  private readonly i18n = inject(I18n);
  private origin: string | null | undefined;
  private started = false;

  start() {
    if (this.started) return;
    this.started = true;
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => void this.apply(e.urlAfterRedirects));
  }

  private canonicalOrigin(): string | null {
    if (this.origin === undefined) {
      const href = this.doc.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.getAttribute('href');
      try {
        this.origin = href ? new URL(href).origin : null;
      } catch {
        this.origin = null;
      }
    }
    return this.origin;
  }

  apply(url: string): Promise<void> {
    const lang = this.i18n.lang();
    return loadSeoLang(lang).then((data) => { if (lang === this.i18n.lang()) this.write(url, lang, pageMeta(url, data)); });
  }

  private write(url: string, lang: string, { title, description }: PageMeta) {
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ name: 'twitter:title', content: title });
    this.meta.updateTag({ name: 'twitter:description', content: description });
    const origin = this.canonicalOrigin();
    if (!origin) return;
    const path = '/' + url.split(/[?#]/)[0].split('/').filter(Boolean).slice(0, 1).join('/');
    const known = path === '/' || path === '/privacy' || path === '/feedback' || path === '/guide' || path === '/offline' || path === '/shortcuts' || path === '/licences' || path === '/open' || TOOLS.some((t) => t.ready && path === `/${t.id}`);
    const shown = known ? path : '/';
    const at = (code: string) => origin + (code === 'en' ? '' : `/${code}`) + (code !== 'en' && shown === '/' ? '/' : shown);
    const href = at(lang);
    this.meta.updateTag({ property: 'og:url', content: href });
    let link = this.doc.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.doc.createElement('link');
      link.rel = 'canonical';
      this.doc.head.appendChild(link);
    }
    link.href = href;
    // The same page in every language, so search engines list the right one for each reader.
    this.doc.querySelectorAll('link[rel="alternate"][hreflang]').forEach((e) => e.remove());
    for (const code of [...LANGS.map((l) => l.id), 'x-default']) {
      const alt = this.doc.createElement('link');
      alt.rel = 'alternate';
      alt.hreflang = code;
      alt.href = at(code === 'x-default' ? 'en' : code);
      this.doc.head.appendChild(alt);
    }
  }
}
