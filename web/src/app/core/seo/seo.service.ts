import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { filter } from 'rxjs';
import { toolIdFromUrl } from '../tools/tool-prefs';
import { TOOLS } from '../tools/tool-registry';
<<<<<<< HEAD
import { HOME_DESCRIPTION, HOME_TITLE, FEEDBACK_DESCRIPTION, FEEDBACK_TITLE, GUIDE_DESCRIPTION, GUIDE_TITLE, PRIVACY_DESCRIPTION, PRIVACY_TITLE, seoDescription, seoTitle } from './seo-text';
=======
import { HOME_DESCRIPTION, HOME_TITLE, FEEDBACK_DESCRIPTION, FEEDBACK_TITLE, PRIVACY_DESCRIPTION, PRIVACY_TITLE, seoDescription, seoTitle } from './seo-text';
>>>>>>> origin/main

export interface PageMeta { title: string; description: string }

export function pageMeta(url: string): PageMeta {
  const id = toolIdFromUrl(url);
  if (id === 'privacy') return { title: PRIVACY_TITLE, description: PRIVACY_DESCRIPTION };
  if (id === 'feedback') return { title: FEEDBACK_TITLE, description: FEEDBACK_DESCRIPTION };
<<<<<<< HEAD
  if (id === 'guide') return { title: GUIDE_TITLE, description: GUIDE_DESCRIPTION };
=======
>>>>>>> origin/main
  const tool = TOOLS.find((t) => t.id === id && t.ready);
  return tool ? { title: seoTitle(tool.name), description: seoDescription(tool.description) } : { title: HOME_TITLE, description: HOME_DESCRIPTION };
}

/** Sets the browser tab title from the same wording the static pages use, instead of per-route strings. */
@Injectable({ providedIn: 'root' })
export class SeoTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.title.setTitle(pageMeta(snapshot.url).title);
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
  private origin: string | null | undefined;
  private started = false;

  start() {
    if (this.started) return;
    this.started = true;
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe((e) => this.apply(e.urlAfterRedirects));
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

  apply(url: string) {
    const { title, description } = pageMeta(url);
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({ property: 'og:title', content: title });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ name: 'twitter:title', content: title });
    this.meta.updateTag({ name: 'twitter:description', content: description });
    const origin = this.canonicalOrigin();
    if (!origin) return;
    const path = '/' + url.split(/[?#]/)[0].split('/').filter(Boolean).slice(0, 1).join('/');
<<<<<<< HEAD
    const known = path === '/' || path === '/privacy' || path === '/feedback' || path === '/guide' || TOOLS.some((t) => t.ready && path === `/${t.id}`);
=======
    const known = path === '/' || path === '/privacy' || path === '/feedback' || TOOLS.some((t) => t.ready && path === `/${t.id}`);
>>>>>>> origin/main
    const href = origin + (known ? path : '/');
    this.meta.updateTag({ property: 'og:url', content: href });
    let link = this.doc.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.doc.createElement('link');
      link.rel = 'canonical';
      this.doc.head.appendChild(link);
    }
    link.href = href;
  }
}
