import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';

interface InstallEvent extends Event { prompt: () => Promise<unknown> }

/**
 * Catches the browser's install offer. Browsers fire `beforeinstallprompt` once, early in the page load, so this
 * is created at startup and the Guide reads it later.
 */
@Injectable({ providedIn: 'root' })
export class InstallPrompt {
  private readonly win = inject(DOCUMENT).defaultView;
  private readonly event = signal<InstallEvent | null>(null);
  readonly installed = signal(!!this.win?.matchMedia?.('(display-mode: standalone)').matches);
  readonly available = () => !!this.event() && !this.installed();

  constructor() {
    const w = this.win;
    if (!w) return;
    const onPrompt = (e: Event) => { e.preventDefault(); this.event.set(e as InstallEvent); };
    const onInstalled = () => { this.installed.set(true); this.event.set(null); };
    w.addEventListener('beforeinstallprompt', onPrompt);
    w.addEventListener('appinstalled', onInstalled);
    inject(DestroyRef).onDestroy(() => { w.removeEventListener('beforeinstallprompt', onPrompt); w.removeEventListener('appinstalled', onInstalled); });
  }

  async prompt(): Promise<void> {
    const e = this.event();
    if (!e) return;
    this.event.set(null); // an event can be used once
    try { await e.prompt(); } catch { /* closed, or refused by the browser */ }
  }
}
