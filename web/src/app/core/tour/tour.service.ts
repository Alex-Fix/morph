import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

export const TOUR_KEY = 'morph.tour';

export interface TourStep {
  /** CSS selectors tried in order; the first one that is on screen is highlighted. None on screen: the card is centred. */
  readonly targets: readonly string[];
  readonly title: string;
  readonly text: string;
  /** Page the step needs. The tour navigates there first. */
  readonly route?: string;
}

export const TOUR_STEPS: readonly TourStep[] = [
  { route: '/', targets: ['input.search'], title: 'Search', text: 'Type a word such as "pdf", "json" or "color" to narrow the list. Press Tab to move on, or use the Next button.' },
  { route: '/', targets: ['section.grid a.card'], title: 'Open any tool', text: 'Each card is a tool. Select one, drop in a file or paste some text, and the result appears on this device. Nothing is uploaded.' },
  { route: '/', targets: ['#tools-nav .star', '.topbar .menu'], title: 'Pin favorites', text: 'The star next to a tool keeps it at the top of this list. On a phone, the Menu button opens this list.' },
  { route: '/', targets: ['#tools-nav app-theme-switch', '.topbar .menu'], title: 'Make it yours', text: 'Pick Light, Dark or another look here. It is remembered on this device only.' },
  { route: '/', targets: ['#tools-nav a[href="/feedback"]', '.topbar .menu'], title: 'Tell us what is missing', text: 'Found a bug or want a new tool? The feedback page sends it straight to us.' },
];

/** Drives the spotlight tour. The overlay component reads this; the Guide page and sidebar start it. */
@Injectable({ providedIn: 'root' })
export class TourService {
  private readonly router = inject(Router);
  private readonly win = inject(DOCUMENT).defaultView;

  readonly steps = TOUR_STEPS;
  private readonly _index = signal<number | null>(null);
  readonly index = this._index.asReadonly();
  readonly active = computed(() => this._index() !== null);
  readonly step = computed(() => { const i = this._index(); return i === null ? null : TOUR_STEPS[i]; });
  readonly finished = signal(this.read());

  async start(): Promise<void> {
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
    if (completed) { this.finished.set(true); this.write(); }
  }

  private async goTo(i: number): Promise<void> {
    const route = TOUR_STEPS[i].route;
    if (route && this.router.url.split(/[?#]/)[0] !== route) await this.router.navigateByUrl(route);
    this._index.set(i);
  }

  private read(): boolean {
    try { return this.win?.localStorage.getItem(TOUR_KEY) === 'done'; } catch { return false; }
  }

  private write(): void {
    try { this.win?.localStorage.setItem(TOUR_KEY, 'done'); } catch { /* storage blocked */ }
  }
}
