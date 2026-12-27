import { Injectable, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../i18n/i18n.service';
import { closestQuery, pageTexts } from '../palette/palette-items';
import { ToolPrefs } from '../tools/tool-prefs';
import { vocabulary } from './correct';
import { Found, buildIndex, find, indexTexts, jobUrl, samePage } from './search';

/** What a search box shows. */
export interface Results extends Found {
  /** The closest words Morph knows, when nothing fits what was typed and these were searched instead. */
  corrected: string | null;
}

/** The shared search in the language shown. What is typed stays in memory: it is never stored, sent or put in the address. */
@Injectable({ providedIn: 'root' })
export class ToolSearch {
  private readonly i18n = inject(I18n);
  private readonly prefs = inject(ToolPrefs);
  private readonly router = inject(Router);
  readonly index = computed(() => buildIndex((x) => this.i18n.t(x)));
  /** Made when the first search finds nothing. */
  private readonly known = computed(() => { const t = (x: string) => this.i18n.t(x); return vocabulary([...indexTexts(t), ...pageTexts(t)]); });

  find(query: string): Results {
    const corrected = this.correct(query);
    const found = find(this.index(), corrected ?? query, { recent: this.prefs.recent(), favorites: this.prefs.favorites() });
    return { ...found, corrected: found.tools.length ? corrected : null };
  }

  /** The query without its typing mistakes, when only that one finds something. */
  correct(query: string): string | null {
    return closestQuery(this.index(), () => this.known(), query);
  }

  /** For people, and for screen readers in front of the number of results. */
  correctedText(words: string): string {
    return this.i18n.t('Showing results for: {q}', { q: words });
  }

  /**
   * Enter in a search box opens the first result: a job link when there is one, else the first tool. Null when there is nothing
   * to open, or when Enter only confirmed text of an input method (Japanese, Chinese).
   */
  openFirst(query: string, ev: KeyboardEvent): Promise<boolean> | null {
    if (ev.isComposing || ev.keyCode === 229 || !query.trim()) return null;
    const { jobs, tools } = this.find(query);
    const tool = tools.find((t) => t.ready);
    const url = jobs.length ? jobUrl(jobs[0]) : tool ? `/${tool.id}` : null;
    if (jobs.length) this.prefs.visitAction(jobs[0].id);
    return url === null ? null : this.router.navigateByUrl(url, { replaceUrl: jobs.length > 0 && samePage(url, this.router.url) });
  }

  /** For screen readers: how many job links stand above the tools, or null when there are none. */
  jobCount(n: number): string | null {
    return n === 0 ? null : n === 1 ? this.i18n.t('1 job link') : this.i18n.t('{n} job links', { n });
  }
}
