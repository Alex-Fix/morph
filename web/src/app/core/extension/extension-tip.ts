import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18n } from '../i18n/i18n.service';
import { STORE_LISTING_URL } from './extension-ids';
import { GetExtension } from './get-extension';

/** If the extension check takes longer than this, the tile waits for the next visit to the home page instead of pushing the tools down. */
export const TIP_DEADLINE_MS = 1000;

/** The "Get the Morph extension" tile on the home page (mockup 10). Its title is no heading, because the tile stands between "All tools" and the group headings. Renders nothing unless GetExtension offers it. */
@Component({
  selector: 'app-extension-tip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './extension-tip.scss',
  template: `
    @if (show()) {
      <div class="box">
        <section class="tip" aria-labelledby="ext-tip-h">
          <img class="logo" src="icons/icon.svg" alt="" width="40" height="40" />
          <div class="tx">
            <p class="title" id="ext-tip-h">{{ i18n.t('Get the Morph extension') }}</p>
            <p>{{ i18n.t('Right-click text or an image on any page and open it here. It runs on this device and uploads nothing.') }}</p>
          </div>
          <a class="get" [href]="url" target="_blank" rel="noopener noreferrer"><span>{{ i18n.t('Add from Chrome Web Store') }}<span class="sr-only"> ({{ i18n.t('opens in a new tab') }})</span></span><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 3H13v6.5M13 3L4 12" /></svg></a>
          <button type="button" class="x" [attr.aria-label]="i18n.t('Hide the extension tip')" (click)="hide()"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg></button>
        </section>
      </div>
    }
  `,
})
export class ExtensionTip {
  protected readonly i18n = inject(I18n);
  private readonly get = inject(GetExtension);
  private readonly doc = inject(DOCUMENT);
  protected readonly url = STORE_LISTING_URL;
  /** The check had not answered in time on this visit. */
  private readonly late = signal(false);
  protected readonly show = computed(() => this.get.tip() && !this.late());

  constructor() {
    if (this.get.presence() !== 'unknown') return;
    const timer = setTimeout(() => { if (this.get.presence() === 'unknown') this.late.set(true); }, TIP_DEADLINE_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
  }

  protected hide(): void {
    this.get.dismiss();
    // The button is about to disappear; keep keyboard focus on the page instead of dropping it to <body>.
    this.doc.getElementById('main')?.focus({ preventScroll: true });
  }
}
