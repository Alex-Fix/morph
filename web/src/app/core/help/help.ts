import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ViewContainerRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { I18n } from '../i18n/i18n.service';
import { lazyPart } from '../lazy/lazy-part';
import { TOOLS } from '../tools/tool-registry';
import { toolIdFromUrl } from '../tools/tool-prefs';

/** A "Help" button above every tool page. It opens a side panel (`HelpPanel`), which is loaded when the page has settled, or by the first click. */
@Component({
  selector: 'app-help-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './help.scss',
  template: `
    @if (tool(); as t) {
      <div class="bar"><button type="button" class="open" aria-haspopup="dialog" (click)="show(t.id)"><span class="q" aria-hidden="true">?</span>{{ i18n.t('Help') }}<span class="sr-only">: {{ i18n.t(t.name) }}</span></button></div>
      <div role="status">@if (panel.slow()) { <p class="note">{{ i18n.t('Opening…') }}</p> }</div>
      @if (failed()) { <p class="note failed" role="alert">{{ i18n.t('This could not be loaded. Check your connection and try again.') }}</p> }
    }
    <ng-container #slot />
  `,
})
export class HelpButton {
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18n);
  private readonly doc = inject(DOCUMENT);
  private readonly slot = viewChild.required('slot', { read: ViewContainerRef });
  protected readonly panel = lazyPart(() => import('./help-panel').then((m) => m.HelpPanel), this.slot);
  protected readonly failed = signal(false);
  private readonly id = signal(toolIdFromUrl(this.router.url));
  protected readonly tool = computed(() => TOOLS.find((t) => t.id === this.id() && t.ready) ?? null);

  constructor() {
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe((e) => {
      this.id.set(toolIdFromUrl(e.urlAfterRedirects));
      this.failed.set(false);
      this.panel.now?.close();
    });
  }

  protected async show(id: string) {
    this.failed.set(false);
    if (this.panel.now) { this.panel.now.show(id); return; }
    // Someone who goes on with something else while it is loading does not want it any more.
    const focused = this.doc.activeElement;
    const events = ['pointerdown', 'keydown'];
    let moved = false;
    const stop = () => { moved = true; };
    for (const e of events) this.doc.addEventListener(e, stop, true);
    const panel = await this.panel.get();
    for (const e of events) this.doc.removeEventListener(e, stop, true);
    if (moved || this.id() !== id || this.doc.activeElement !== focused) return;
    if (panel) panel.show(id); else this.failed.set(true);
  }
}
