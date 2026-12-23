import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Box, placeCard } from './placement';
import { I18n } from '../i18n/i18n.service';
import { TourService } from './tour.service';

/** The spotlight and the card of the guided tour. Lives once in the app shell; shows nothing until the tour starts. */
@Component({
  selector: 'app-tour',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (tour.step(); as s) {
      @if (hole(); as h) { <div class="hole" aria-hidden="true" [style.top.px]="h.top" [style.left.px]="h.left" [style.width.px]="h.width" [style.height.px]="h.height"></div> }
      @else { <div class="veil" aria-hidden="true"></div> }
      <div #card class="card" role="dialog" aria-labelledby="tour-h" aria-describedby="tour-t" tabindex="-1"
        [style.top.px]="pos().top" [style.left.px]="pos().left" (keydown)="onKey($event)">
        <p class="count num">{{ i18n.t('Step {n} of {total}', { n: (tour.index() ?? 0) + 1, total: tour.steps.length }) }}</p>
        <h2 id="tour-h">{{ i18n.t(s.title) }}</h2>
        <p id="tour-t">{{ i18n.t(s.text) }}</p>
        <div class="actions">
          <button type="button" class="link" (click)="tour.stop(false)">{{ i18n.t('Skip tour') }}</button>
          <span class="steps">
            @if ((tour.index() ?? 0) > 0) { <button type="button" class="btn" (click)="tour.back()">{{ i18n.t('Back') }}</button> }
            <button type="button" class="btn primary" (click)="tour.next()">{{ i18n.t(last() ? 'Finish' : 'Next') }}</button>
          </span>
        </div>
      </div>
    }
  `,
  styles: `
    :host { display: contents; }
    .veil { position: fixed; inset: 0; z-index: 90; background: rgba(0, 0, 0, 0.5); pointer-events: none; }
    .hole { position: fixed; z-index: 90; border-radius: 10px; box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.5), 0 0 0 3px var(--focus); pointer-events: none; }
    .card { position: fixed; z-index: 91; box-sizing: border-box; width: min(340px, calc(100vw - 24px)); padding: 16px 18px; border-radius: 16px; background: var(--surface); color: var(--text); box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35), 0 0 0 1px var(--hairline); font-size: 14px; line-height: 1.5; }
    .card:focus { outline: none; }
    .card:focus-visible { outline: 3px solid var(--focus); }
    h2 { margin: 0 0 4px; font-size: 17px; font-weight: 600; }
    p { margin: 0 0 12px; color: var(--muted); }
    .count { margin: 0 0 2px; font-size: 12px; font-weight: 600; color: var(--text-2); }
    /* With long labels Back and Next move to their own line together. */
    .actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; }
    .steps { display: flex; gap: 8px; margin-left: auto; }
    .btn { height: 36px; padding: 0 14px; border-radius: 8px; border: 1px solid var(--control-border); background: var(--surface); font: 14px var(--font); color: var(--text); cursor: pointer; }
    .btn.primary { background: var(--link); border-color: var(--link); color: var(--on-link); font-weight: 600; }
    .link { font: inherit; white-space: nowrap; background: none; border: 0; padding: 8px 4px; min-height: 44px; color: var(--link); cursor: pointer; text-decoration: underline; }
    @media (forced-colors: active) { .hole { box-shadow: none; outline: 3px solid Highlight; } .veil { background: transparent; } .card { border: 1px solid CanvasText; } }
    .btn:focus-visible, .link:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    @media (hover: none) and (pointer: coarse) { .btn { min-height: 44px; min-width: 44px; } }
  `,
})
export class TourOverlay {
  protected readonly tour = inject(TourService);
  protected readonly i18n = inject(I18n);
  private readonly doc = inject(DOCUMENT);
  private readonly cardRef = viewChild<ElementRef<HTMLElement>>('card');
  private readonly target = signal<Box | null>(null);
  private readonly view = signal({ width: 0, height: 0 });
  private readonly cardSize = signal({ width: 340, height: 180 });

  protected readonly last = computed(() => this.tour.index() === this.tour.steps.length - 1);
  protected readonly hole = computed(() => {
    const t = this.target();
    return t ? { top: t.top - 6, left: t.left - 6, width: t.width + 12, height: t.height + 12 } : null;
  });
  protected readonly pos = computed(() => placeCard(this.hole(), this.cardSize(), this.view()));

  constructor() {
    const win = this.doc.defaultView;
    const measure = () => this.measure();
    win?.addEventListener('resize', measure);
    win?.addEventListener('scroll', measure, true);
    inject(DestroyRef).onDestroy(() => { win?.removeEventListener('resize', measure); win?.removeEventListener('scroll', measure, true); });
    effect(() => {
      if (!this.tour.step()) return;
      // Wait for the page to render the step's route, then find the element, bring it into view and move focus to the card.
      afterNextRender(() => setTimeout(() => this.show()), { injector: this.injector });
    });
  }
  private readonly injector = inject(Injector);

  /**
   * Esc ends the tour wherever focus is, because the page behind the card stays usable. The one exception is the code
   * editor: Esc there only closes its find panel or lets the next Tab leave it (the editor stops it from bubbling).
   */
  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.tour.active()) this.tour.stop(false);
  }

  protected onKey(_e: KeyboardEvent): void { /* Esc is handled on the document */ }

  private show(tries = 0): void {
    if (!this.tour.step()) return;
    const el = this.find();
    // The page may still be drawing (a lazy route, the tool grid): look again a few times before giving up on a highlight.
    if (!el && tries < 10) { setTimeout(() => this.show(tries + 1), 100); return; }
    el?.scrollIntoView({ block: 'center', inline: 'nearest' });
    this.measure();
    this.cardRef()?.nativeElement.focus({ preventScroll: true });
  }

  private find(): HTMLElement | null {
    const step = this.tour.step();
    if (!step) return null;
    for (const sel of step.targets) {
      const el = this.doc.querySelector<HTMLElement>(sel);
      if (el && el.getClientRects().length > 0) return el;
    }
    return null;
  }

  private measure(): void {
    const win = this.doc.defaultView;
    if (!win || !this.tour.step()) return;
    this.view.set({ width: win.innerWidth, height: win.innerHeight });
    const card = this.cardRef()?.nativeElement;
    if (card) this.cardSize.set({ width: card.offsetWidth, height: card.offsetHeight });
    const r = this.find()?.getBoundingClientRect();
    this.target.set(r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null);
  }
}
