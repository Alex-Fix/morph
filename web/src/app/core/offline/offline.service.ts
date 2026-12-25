import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, isDevMode, signal } from '@angular/core';
import { SPEECH_CACHE } from '../speech/speech-models';
import { SpeechModelService } from '../speech/speech-model.service';
import { Blocker, Connection, HeavyList, OfflineBlock, blocker, offlineBlock, BGREMOVE_CACHE, NOTES_CACHE, PIANO_CACHE, SAMPLES_CACHE, isEngineCache, isSwCache, parseHeavyList } from './offline';

export type OfflineState = 'idle' | 'working' | 'done' | 'error';

@Injectable({ providedIn: 'root' })
export class OfflineService {
  private readonly win = inject(DOCUMENT).defaultView!;
  private readonly speech = inject(SpeechModelService);
  private list: HeavyList = { files: [], bytes: 0 };

  readonly online = signal(this.win.navigator.onLine);
  /** Whether a service worker controls this page, which is what makes the downloaded files available offline. */
  readonly supported = signal('serviceWorker' in this.win.navigator && 'caches' in this.win);
  /** Why offline use and installing cannot work on this page, or null when they can. */
  readonly block: OfflineBlock = offlineBlock(this.win, isDevMode());
  readonly controlled = signal(!!this.win.navigator.serviceWorker?.controller);
  readonly state = signal<OfflineState>('idle');
  readonly message = signal<string | null>(null);
  readonly done = signal(0);
  readonly total = signal(0);
  readonly bytes = signal(0);
  readonly heavyBytes = signal(0);
  readonly heavyCached = signal(false);
  readonly usage = signal<{ used: number; quota: number } | null>(null);
  readonly pendingBlocker = signal<Blocker>(null);
  readonly percent = computed(() => (this.heavyBytes() ? Math.min(100, Math.round((this.bytes() / this.heavyBytes()) * 100)) : 0));

  private started = false;
  start(): void {
    if (this.started) return;
    this.started = true;
    this.win.addEventListener('online', () => this.online.set(true));
    // The files may have been saved as a side effect of using a tool, so look again when the connection drops.
    this.win.addEventListener('offline', () => { this.online.set(false); void this.refresh(); });
    this.win.navigator.serviceWorker?.addEventListener('controllerchange', () => this.controlled.set(!!this.win.navigator.serviceWorker?.controller));
    void this.refresh();
  }

  /** Reads the file list, checks which of them are stored, and reads the storage numbers. */
  async refresh(): Promise<void> {
    if (!this.supported()) return;
    try {
      if (!this.list.files.length) {
        const res = await this.win.fetch('/offline.json', { cache: 'no-cache' });
        if (res.ok) this.list = parseHeavyList(await res.json());
      }
    } catch { /* offline and never loaded: the list stays empty */ }
    this.heavyBytes.set(this.list.bytes);
    const cached = await Promise.all(this.list.files.map((f) => this.win.caches.match(f.url).then((r) => !!r, () => false)));
    this.heavyCached.set(this.list.files.length > 0 && cached.every(Boolean));
    if (this.heavyCached() && this.state() !== 'working') { this.state.set('done'); this.message.set(null); }
    try {
      const e = await this.win.navigator.storage?.estimate?.();
      this.usage.set(e?.usage !== undefined && e?.quota !== undefined ? { used: e.usage, quota: e.quota } : null);
    } catch { this.usage.set(null); }
  }

  /** Downloads the heavy files through the service worker, which stores them. `force` skips the data saver warning. */
  async makeAvailable(force = false): Promise<void> {
    if (this.state() === 'working') return;
    this.state.set('working'); // before the first await, so a double click cannot start two downloads
    this.message.set(null);
    this.pendingBlocker.set(null);
    this.done.set(0);
    this.bytes.set(0);
    if (!this.supported() || !this.controlled()) {
      this.state.set('error');
      this.message.set(this.supported() ? 'Offline support starts after the page is reloaded once. Reload, then try again.' : 'This browser cannot store files for offline use.');
      return;
    }
    await this.refresh();
    if (!this.list.files.length) { this.state.set('error'); this.message.set('The list of files could not be loaded. Check your connection and try again.'); return; }
    const need = this.list.files.reduce((n, f) => n + f.size, 0);
    const est = this.usage();
    const conn = (this.win.navigator as Navigator & { connection?: Connection }).connection;
    const why = blocker(need, est ? { usage: est.used, quota: est.quota } : {}, force ? undefined : conn);
    if (why === 'storage') { this.state.set('error'); this.message.set('There is not enough free storage on this device for the offline files.'); return; }
    if (why === 'saver') { this.state.set('idle'); this.pendingBlocker.set('saver'); return; }
    this.total.set(this.list.files.length);
    try {
      for (const f of this.list.files) {
        const res = await this.win.fetch(f.url);
        if (!res.ok || !res.body) throw new Error(f.url);
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          this.bytes.update((b) => b + value.length);
        }
        this.done.update((d) => d + 1);
      }
      await this.refresh();
      this.state.set(this.heavyCached() ? 'done' : 'error');
      if (!this.heavyCached()) this.message.set('The files were downloaded but could not be stored. Try again, or free some space.');
    } catch {
      this.state.set('error');
      this.message.set('The download stopped. Your connection may have dropped. Nothing is lost; try again.');
      await this.refresh();
    }
  }

  /** Removes the saved copies: just the large ffmpeg engine, or everything the service worker holds. The app keeps working online. */
  async clear(scope: 'engine' | 'all' = 'all'): Promise<void> {
    if (!this.supported() || this.state() === 'working') return;
    try {
      if (scope === 'all') {
        // Unregister first, so the worker cannot refill what is deleted next.
        const regs = await this.win.navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
        this.controlled.set(false);
      }
      const names = (await this.win.caches.keys()).filter((n) => isSwCache(n) && (scope === 'all' || isEngineCache(n)));
      await Promise.all(names.map((n) => this.win.caches.delete(n)));
      // "Everything" includes the saved speech, background-removal, notes and piano models and the piano sound; removing just the engines leaves them.
      if (scope === 'all') { await this.win.caches.delete(SPEECH_CACHE); await this.win.caches.delete(BGREMOVE_CACHE); await this.win.caches.delete(NOTES_CACHE); await this.win.caches.delete(PIANO_CACHE); await this.win.caches.delete(SAMPLES_CACHE); await this.speech.refresh(); }
      this.state.set('idle');
      this.message.set(scope === 'all' ? 'Offline data removed. Morph saves itself again the next time you open it online.' : 'The video and audio engine was removed from this device.');
    } catch {
      this.state.set('error');
      this.message.set('Could not remove the offline data.');
    }
    await this.refresh();
  }
}
