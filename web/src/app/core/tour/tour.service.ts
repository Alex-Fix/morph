import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';

export const TOUR_KEY = 'morph.tour';
export const BANNER_KEY = 'morph.tour-banner';

export interface TourStep {
  /** CSS selectors tried in order; the first one that is on screen is highlighted. None on screen: the card is centred. */
  readonly targets: readonly string[];
  readonly title: string;
  readonly text: string;
  /** Page the step needs. The tour navigates there first. */
  readonly route?: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  { route: '/', targets: ['input.search'], title: 'Search', text: 'Type what you want to do, for example "sign a pdf" or "shrink photo". The list then shows only the tools for that job.' },
  { route: '/', targets: ['.tools a.card'], title: 'Open any tool', text: 'Each card is a tool. Select one, drop in a file or paste some text, and the result appears on this device. Nothing is uploaded.' },
  { route: '/', targets: ['#tools-nav .star', '#tools-nav .glabel', '.topbar .menu'], title: 'Pin favorites', text: 'The star next to a tool keeps it at the top of this list. On a phone, the Menu button opens this list.' },
  { route: '/', targets: ['#tools-nav app-theme-switch', '.topbar .menu'], title: 'Make it yours', text: 'Pick Light, Dark or another look here (on a phone, open the Menu first). It is remembered on this device only.' },
  { route: '/', targets: ['#tools-nav a[href$="/feedback"]', '.topbar .menu'], title: 'Tell us what is missing', text: 'Found a bug or want a new tool? The feedback page sends it straight to us (on a phone, it is in the Menu).' },
];

/** Drives the spotlight tour. The overlay component reads this; the Guide page and sidebar start it. */
@Injectable({ providedIn: 'root' })
export class TourService {
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly win = this.doc.defaultView;
  private opener: HTMLElement | null = null;
  private navigating = false;
  /** How far the sidebar was scrolled before the tour, whose steps scroll it to their targets. */
  private navScroll = 0;

  readonly steps = TOUR_STEPS;
  private readonly _index = signal<number | null>(null);
  readonly index = this._index.asReadonly();
  readonly active = computed(() => this._index() !== null);
  readonly step = computed(() => { const i = this._index(); return i === null ? null : TOUR_STEPS[i]; });
  readonly finished = signal(this.read());
  /** The tour could not be loaded, and a message says so. */
  readonly failed = signal(false);
  private readonly bannerDismissed = signal(this.readKey(BANNER_KEY) === 'dismissed');
  /** The home page invites first-time visitors to the tour until they take it or dismiss the invitation. */
  readonly showBanner = computed(() => !this.finished() && !this.bannerDismissed());

  dismissBanner(): void {
    this.bannerDismissed.set(true);
    try { this.win?.localStorage.setItem(BANNER_KEY, 'dismissed'); } catch { /* storage blocked */ }
  }

  constructor() {
    // The person went somewhere else (clicked a tool, the browser's Back button): the tour no longer fits the page.
    this.router.events.subscribe((e) => { if (e instanceof NavigationStart && !this.navigating && this.active()) this.stop(false); });
  }

  async start(): Promise<void> {
    // Started again while it runs (from Quick open): the sidebar is already moved, so keep the first position.
    if (!this.active()) this.navScroll = this.nav()?.scrollTop ?? 0;
    this.opener = this.doc.activeElement instanceof HTMLElement ? this.doc.activeElement : null;
    await this.goTo(0);
  }

  async next(): Promise<void> {
    const i = this._index();
    if (i === null) return;
    if (i >= TOUR_STEPS.length - 1) this.stop(true);
    else await this.goTo(i + 1);
  }

  async back(): Promise<void> {
    const i = this._index();
    if (i !== null && i > 0) await this.goTo(i - 1);
  }

  /** Ends the tour. Finishing it, or skipping at the last step, counts as done. */
  stop(completed: boolean): void {
    this._index.set(null);
    const nav = this.nav();
    if (nav) nav.scrollTop = this.navScroll;
    if (completed) { this.finished.set(true); this.write(); }
    // Give focus back to what opened the tour, or to the page content when that is gone after a route change.
    setTimeout(() => {
      const back = this.opener && this.doc.contains(this.opener) ? this.opener : this.doc.getElementById('main');
      back?.focus({ preventScroll: true });
      this.opener = null;
    });
  }

  /** Forgets that the tour was finished. */
  reset(): void {
    this.finished.set(false);
    try { this.win?.localStorage.removeItem(TOUR_KEY); } catch { /* storage blocked */ }
  }

  private nav(): HTMLElement | null {
    return this.doc.getElementById('tools-nav');
  }

  private async goTo(i: number): Promise<void> {
    const route = TOUR_STEPS[i].route;
    if (route && this.router.url.split(/[?#]/)[0] !== route) {
      this.navigating = true;
      try {
        if (!(await this.router.navigateByUrl(route))) return;
      } catch {
        return;
      } finally {
        this.navigating = false;
      }
    }
    this._index.set(i);
  }

  private read(): boolean {
    return this.readKey(TOUR_KEY) === 'done';
  }

  private readKey(key: string): string | null {
    try { return this.win?.localStorage.getItem(key) ?? null; } catch { return null; }
  }

  private write(): void {
    try { this.win?.localStorage.setItem(TOUR_KEY, 'done'); } catch { /* storage blocked */ }
  }
}
