import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, inject, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { I18n } from '../i18n/i18n.service';
import { TourService } from './tour.service';

/**
 * Greets a first-time visitor with a small dialog: take the tour, read the guide, or carry on.
 * It uses the browser's modal dialog, which traps focus, closes on Escape and makes the page behind inert.
 * Whatever the person chooses, it is not shown again on this device.
 */
@Component({
  selector: 'app-welcome',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './welcome.scss',
  template: `
    <dialog #dlg aria-labelledby="w-title" aria-describedby="w-text" (close)="onClose()" (cancel)="choice = 'later'">
      <h2 id="w-title">{{ i18n.t('Welcome to Morph') }}</h2>
      <p id="w-text">{{ i18n.t('Convert, edit and inspect files right in your browser. Nothing is uploaded. Want a quick 2-minute tour of search, tools, favorites and themes?') }}</p>
      <div class="actions">
        <button type="button" class="b primary" (click)="choose('tour')">{{ i18n.t('Start the tour') }}</button>
        <a class="b" routerLink="/guide" (click)="choice = 'guide'; dlg.close()">{{ i18n.t('Open the guide') }}</a>
        <button type="button" class="b" (click)="choose('later')">{{ i18n.t('Not now') }}</button>
      </div>
    </dialog>
  `,
})
export class Welcome implements OnDestroy {
  protected readonly i18n = inject(I18n);
  private readonly tour = inject(TourService);
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  protected choice: 'tour' | 'guide' | 'later' = 'later';
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      // Wait a moment so the page paints first. Not on the guide itself, not while a tour is already running,
      // and not over the offer of another language: the greeting then comes in the language the person ends up with.
      if (this.tour.showBanner() && !this.tour.active() && !this.i18n.offer()) this.schedule();
      else this.cancel();
    });
    this.router.events.subscribe((e) => { if (e instanceof NavigationEnd && /^\/guide(\/|\?|#|$)/.test(e.urlAfterRedirects)) this.close(); });
  }

  private schedule(delay = 1200): void {
    if (this.timer !== undefined) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const d = this.dlg().nativeElement;
      if (!this.tour.showBanner() || this.tour.active() || d.open || /^\/guide/.test(this.router.url)) return;
      // Never interrupt someone who is typing, or who has the phone menu open: look again in a few seconds.
      const el = this.doc.activeElement;
      const typing = el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) && el !== this.doc.querySelector('input.search');
      if (typing || this.doc.getElementById('main')?.hasAttribute('inert')) { this.schedule(3000); return; }
      this.choice = 'later';
      d.showModal();
    }, delay);
  }

  private cancel(): void {
    if (this.timer !== undefined) { clearTimeout(this.timer); this.timer = undefined; }
  }

  private close(): void {
    this.cancel();
    const d = this.dlg().nativeElement;
    if (d.open) d.close();
  }

  protected choose(c: 'tour' | 'later'): void {
    this.choice = c;
    this.dlg().nativeElement.close();
  }

  protected onClose(): void {
    this.tour.dismissBanner();
    if (this.choice === 'tour') void this.tour.start();
    else if (this.choice === 'later') setTimeout(() => this.doc.getElementById('main')?.focus({ preventScroll: true }));
  }

  ngOnDestroy(): void { this.cancel(); }
}
