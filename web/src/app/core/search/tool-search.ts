import { Injectable, Signal, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Entered } from '../handoff/enter-tool';
import { I18n } from '../i18n/i18n.service';
import { closestQuery, pageTexts } from '../palette/palette-items';
import { ToolPrefs } from '../tools/tool-prefs';
import { UnitAnswer, UnitAnswers } from '../units/unit-answers';
import { vocabulary } from './correct';
import { Found, buildIndex, find, indexTexts, jobUrl, samePage } from './search';

/** What a search box shows. */
export interface Results extends Found {
  /** The closest words Morph knows, when nothing fits what was typed and these were searched instead. */
  corrected: string | null;
  /** The answer to "10 km in miles", above everything else. */
  answer: UnitAnswer | null;
}

/** The shared search in the language shown. What is typed stays in memory: it is never stored, sent or put in the address. */
@Injectable({ providedIn: 'root' })
export class ToolSearch {
  private readonly i18n = inject(I18n);
  private readonly prefs = inject(ToolPrefs);
  private readonly router = inject(Router);
  private readonly units = inject(UnitAnswers);
  readonly index = computed(() => buildIndex((x) => this.i18n.t(x)));
  /** Made when the first search finds nothing. */
  private readonly known = computed(() => { const t = (x: string) => this.i18n.t(x); return vocabulary([...indexTexts(t), ...pageTexts(t)]); });

  find(query: string): Results {
    const answer = this.units.answer(query);
    const corrected = this.correct(query);
    const found = find(this.index(), corrected ?? query, { recent: this.prefs.recent(), favorites: this.prefs.favorites() });
    return { ...found, corrected: found.tools.length ? corrected : null, answer };
  }

  answer(query: string): UnitAnswer | null { return this.units.answer(query); }

  /** Opens the unit converter filled in, in memory. */
  async openAnswer(a: UnitAnswer): Promise<Entered> {
    this.failed.set(null);
    const end = await this.units.open(a);
    if (end === 'failed') this.failed.set(a);
    return end;
  }

  /** The answer whose converter could not be loaded. Typing makes another answer, so the message goes by itself. */
  readonly failed = signal<UnitAnswer | null>(null);

  /** For Enter right after the first digit: the units, while they are still on their way. */
  pendingAnswer(query: string): Promise<void> | null { return this.units.pending(query); }

  /** The query without its typing mistakes, when only that one finds something. An amount with units is right as it is. */
  correct(query: string): string | null {
    if (this.answer(query)) return null;
    return closestQuery(this.index(), () => this.known(), query);
  }

  /** For people, and for screen readers in front of the number of results. */
  correctedText(words: string): string {
    return this.i18n.t('Showing results for: {q}', { q: words });
  }

  /**
   * Enter in a search box opens the first result: the unit converter for an answer, a job link when there is one, else the first tool. Null when there is nothing
   * to open, or when Enter only confirmed text of an input method (Japanese, Chinese).
   */
  openFirst(typed: Signal<string>, ev: KeyboardEvent): Promise<boolean> | null {
    const query = typed();
    if (ev.isComposing || ev.keyCode === 229 || !query.trim()) return null;
    // Not when something else was typed or opened while the units were loading.
    const url = this.router.url;
    const wait = this.pendingAnswer(query);
    return wait ? wait.then(() => (typed() === query && this.router.url === url && this.openBest(query)) || false) : this.openBest(query);
  }

  private openBest(query: string): Promise<boolean> | null {
    const { answer, jobs, tools } = this.find(query);
    if (answer) return this.openAnswer(answer).then((end) => end === 'opened');
    const tool = tools.find((t) => t.ready);
    const url = jobs.length ? jobUrl(jobs[0]) : tool ? `/${tool.id}` : null;
    if (jobs.length) this.prefs.visitAction(jobs[0].id);
    return url === null ? null : this.router.navigateByUrl(url, { replaceUrl: jobs.length > 0 && samePage(url, this.router.url) });
  }

  /** The status line for screen readers: the answer, what was searched instead, and how much was found. */
  status({ answer, corrected, jobs, tools }: Results): string {
    const count = tools.length === 1 ? this.i18n.t('1 tool') : this.i18n.t('{n} tools', { n: tools.length });
    const links = this.jobCount(jobs.length);
    const found = answer && !tools.length ? links : links ? `${links}, ${count}` : count;
    const first = [answer?.text, corrected && this.correctedText(corrected)].filter(Boolean).map((x) => (x!.endsWith('.') ? x : `${x}.`));
    return [...first, found].filter(Boolean).join(' ');
  }

  /** For screen readers: how many job links stand above the tools, or null when there are none. */
  jobCount(n: number): string | null {
    return n === 0 ? null : n === 1 ? this.i18n.t('1 job link') : this.i18n.t('{n} job links', { n });
  }
}
