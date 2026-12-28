import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal } from '@angular/core';
import { Intake } from '../handoff/intake';
import { OfflineService } from '../offline/offline.service';
import { TourService } from '../tour/tour.service';
import { AppUpdate } from '../update/app-update';
import type { Lang } from './i18n';
import { I18n } from './i18n.service';

/**
 * The words of the bar, each in the language it offers. They are here and not in the dictionaries, because only the texts of
 * the language on screen are loaded, and this bar speaks the other one. The type asks for every language.
 */
export const OFFER_TEXTS: Readonly<Record<Lang, { view: string; close: string }>> = {
  en: { view: 'View in English', close: 'Close' },
  pl: { view: 'Zobacz po polsku', close: 'Zamknij' },
  uk: { view: 'Переглянути українською', close: 'Закрити' },
  de: { view: 'Auf Deutsch ansehen', close: 'Schließen' },
  es: { view: 'Ver en español', close: 'Cerrar' },
  fr: { view: 'Voir en français', close: 'Fermer' },
  pt: { view: 'Ver em português', close: 'Fechar' },
  it: { view: 'Visualizza in italiano', close: 'Chiudi' },
  tr: { view: 'Türkçe görüntüle', close: 'Kapat' },
};

/**
 * Offers a visitor their browser's language instead of sending them there. It floats over the bottom of the page, so nothing moves
 * when it appears, and comes early in the page's order for keyboard and screen reader users. Loaded only when there is an offer.
 * `data-nosnippet`: a search engine that runs the page must not quote words of another language.
 */
@Component({
  selector: 'app-language-offer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status' },
  template: `
    @if (shown(); as l) {
      <div class="bar" data-nosnippet [attr.lang]="l">
        <button type="button" class="view" (click)="i18n.switchTo(l)">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true"><circle cx="8" cy="8" r="6.3" /><path d="M1.7 8h12.6M8 1.7c4 3.8 4 8.8 0 12.6M8 1.7c-4 3.8-4 8.8 0 12.6" /></svg>
          <span>{{ texts[l].view }}</span>
        </button>
        <button type="button" class="x" [attr.aria-label]="texts[l].close" (click)="close()">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
        </button>
      </div>
    }
  `,
  styles: `
    :host { position: fixed; z-index: 20; left: max(16px, env(safe-area-inset-left)); right: max(16px, env(safe-area-inset-right)); bottom: max(16px, env(safe-area-inset-bottom)); width: fit-content; margin-inline: auto; }
    .bar { display: flex; align-items: center; gap: 4px; box-sizing: border-box; max-width: 100%; padding: 4px; border-radius: 14px; background: var(--surface); box-shadow: 0 8px 28px rgba(0, 0, 0, 0.25), 0 0 0 1px var(--hairline); }
    button { min-height: 44px; border: 0; border-radius: 10px; background: transparent; font: 600 15px var(--font); cursor: pointer; }
    .x:hover { background: var(--hover); }
    /* No grey behind it: in the light theme the link colour would drop below 4.5:1. */
    .view:hover { text-decoration: underline; }
    button:focus-visible { outline: 3px solid var(--focus); outline-offset: 0; }
    .view { min-width: 0; display: flex; align-items: center; gap: 8px; padding: 0 12px; color: var(--link); text-align: start; }
    .view span { min-width: 0; overflow-wrap: anywhere; }
    svg { flex: none; }
    .x { flex: none; display: grid; place-items: center; width: 44px; padding: 0; color: var(--text-2); }
    /* Where app.scss shows the 248px sidebar: in the middle of the page beside it. */
    @media not ((max-width: 720px) or ((max-height: 480px) and (pointer: coarse))) { :host { left: calc(248px + 16px); } }
    @media (forced-colors: active) { .bar { border: 1px solid CanvasText; } }
    @media print { :host { display: none; } }
  `,
})
export class LanguageOffer {
  protected readonly i18n = inject(I18n);
  private readonly update = inject(AppUpdate);
  private readonly offline = inject(OfflineService);
  private readonly tour = inject(TourService);
  private readonly doc = inject(DOCUMENT);
  protected readonly texts = OFFER_TEXTS;
  /** The bar comes a moment after its live region: a region that is added together with its text is often not read. */
  private readonly ready = signal(false);

  private readonly intake = inject(Intake);

  /**
   * Not over the messages that use the same place, not in the tour (which is active while it still says "Opening…"), and not once a
   * file or text has come in, which the new page would lose.
   */
  protected readonly shown = computed(() => {
    const busy = this.update.ready() || this.update.broken() || !this.offline.online() || this.tour.active() || this.tour.failed() || this.intake.used();
    return this.ready() && !busy ? this.i18n.offer() : null;
  });

  constructor() {
    const timer = setTimeout(() => this.ready.set(true), 100);
    // What gets the focus by keyboard must not end up under the bar.
    const page = this.doc.documentElement.style;
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const injector = inject(Injector);
    effect(() => {
      const on = this.shown() !== null;
      // Measured once it is drawn. (`afterRenderEffect` would do both, but adds 1 kB to the first download.)
      afterNextRender(() => { page.scrollPaddingBottom = on ? `${host.offsetHeight + 32}px` : ''; }, { injector });
    });
    inject(DestroyRef).onDestroy(() => { clearTimeout(timer); page.scrollPaddingBottom = ''; });
  }

  protected close(): void {
    this.i18n.closeOffer();
    // The button that had focus is gone; keep keyboard and screen reader users in the page, not on <body>.
    this.doc.getElementById('main')?.focus({ preventScroll: true });
  }
}
