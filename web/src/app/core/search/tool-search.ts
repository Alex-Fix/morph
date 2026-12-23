import { Injectable, computed, inject } from '@angular/core';
import { I18n } from '../i18n/i18n.service';
import { ToolPrefs } from '../tools/tool-prefs';
import { Found, buildIndex, find } from './search';

/** The shared search in the language shown. What is typed stays in memory: it is never stored, sent or put in the address. */
@Injectable({ providedIn: 'root' })
export class ToolSearch {
  private readonly i18n = inject(I18n);
  private readonly prefs = inject(ToolPrefs);
  readonly index = computed(() => buildIndex((x) => this.i18n.t(x)));

  find(query: string): Found {
    return find(this.index(), query, { recent: this.prefs.recent(), favorites: this.prefs.favorites() });
  }

  /** For screen readers: how many job links stand above the tools, or null when there are none. */
  jobCount(n: number): string | null {
    return n === 0 ? null : n === 1 ? this.i18n.t('1 job link') : this.i18n.t('{n} job links', { n });
  }
}
