import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';
import { BgError, BgFailure, BG_CACHE, BG_MODEL, bgModelUrl, sha256Hex } from './bg-model';
import { downloadBytes } from './bg-download';

export type BgModelStatus = 'unknown' | 'missing' | 'downloading' | 'ready' | 'failed';

/**
 * Gets the background-removal model from this site's own /models/ folder and keeps it in the browser's Cache API, so the tool
 * works offline afterwards. The model is checked against its sha256 before it is used. It never comes from another site.
 */
@Injectable()
export class BgModelService {
  private readonly win = inject(DOCUMENT).defaultView!;
  private ctrl?: AbortController;
  private memory?: Uint8Array;
  private inflight?: Promise<Uint8Array>;

  readonly model = BG_MODEL;
  readonly supported = typeof this.win.caches !== 'undefined' && typeof this.win.WebAssembly !== 'undefined';
  readonly status = signal<BgModelStatus>('unknown');
  readonly savedBytes = signal(0);
  readonly failure = signal<BgFailure | null>(null);
  /** Milliseconds without data before a download is given up; a field so a test can shorten it. */
  stallMs = 30000;

  /** Deletes what else is in the model cache (an older model's file), so a changed model does not leave its predecessor on the device. */
  private async prune(cache: Cache): Promise<void> {
    const keep = new URL(bgModelUrl(), this.win.location.href).href;
    try {
      for (const req of await cache.keys()) if (new URL(req.url, this.win.location.href).href !== keep) await cache.delete(req);
    } catch { /* best effort */ }
  }

  /** Looks in the cache for the model. */
  async refresh(): Promise<void> {
    if (this.status() === 'downloading') return;
    if (!this.supported) { this.status.set('failed'); this.failure.set('unsupported'); return; }
    try {
      const cache = await this.win.caches.open(BG_CACHE);
      await this.prune(cache);
      const r = await cache.match(bgModelUrl());
      const len = r?.headers.get('content-length');
      if (r && len !== null && Number(len) === this.model.bytes) { this.status.set('ready'); this.failure.set(null); return; }
    } catch { /* storage not available: the model counts as not downloaded */ }
    if (this.status() !== 'failed') this.status.set('missing');
  }

  /** The verified model bytes: from memory, from the cache, or downloaded now. Throws a BgError (cancelling throws an AbortError). */
  bytes(): Promise<Uint8Array> {
    if (this.memory) return Promise.resolve(this.memory);
    // A second caller (the page's button and a picture picked meanwhile) waits for the same download.
    return (this.inflight ??= this.load().finally(() => { this.inflight = undefined; }));
  }

  private async load(): Promise<Uint8Array> {
    if (!this.supported) throw this.fail('unsupported');
    const url = bgModelUrl();
    try {
      const cache = await this.win.caches.open(BG_CACHE).catch(() => undefined);
      if (cache) await this.prune(cache);
      const hit = await cache?.match(url).catch(() => undefined);
      if (hit) {
        const bytes = new Uint8Array(await hit.arrayBuffer());
        if (bytes.length === this.model.bytes && (await sha256Hex(bytes)) === this.model.sha256) {
          this.memory = bytes;
          this.status.set('ready');
          return bytes;
        }
        await cache!.delete(url).catch(() => false); // damaged copy: fetch it again
      }
      this.status.set('downloading');
      this.savedBytes.set(0);
      this.failure.set(null);
      this.ctrl = new AbortController();
      const bytes = await downloadBytes(url, this.model.bytes, { signal: this.ctrl.signal, stallMs: this.stallMs, onProgress: (n) => this.savedBytes.set(n), fetchFn: (u, i) => this.win.fetch(u, i) });
      if ((await sha256Hex(bytes)) !== this.model.sha256) throw new BgError('corrupt');
      try {
        await cache?.put(url, new Response(bytes as Uint8Array<ArrayBuffer>, { headers: { 'content-type': 'application/octet-stream', 'content-length': String(bytes.length) } }));
      } catch (e) {
        // Not being able to keep it is not fatal for this run, but the visitor should know why it will be downloaded again.
        if (e instanceof DOMException && e.name === 'QuotaExceededError') this.failure.set('storage');
      }
      this.memory = bytes;
      this.status.set('ready');
      this.savedBytes.set(this.model.bytes);
      return bytes;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') { this.status.set('missing'); this.savedBytes.set(0); throw e; }
      throw this.fail(e instanceof BgError ? e.failure : 'interrupted');
    } finally {
      this.ctrl = undefined;
    }
  }

  /** Stops a running download. */
  cancel(): void { this.ctrl?.abort(); }

  /** Deletes the saved model (and the copy in memory). */
  async remove(): Promise<void> {
    this.memory = undefined;
    try { await (await this.win.caches.open(BG_CACHE)).delete(bgModelUrl()); } catch { /* nothing to delete */ }
    this.status.set('missing');
    this.savedBytes.set(0);
  }

  private fail(f: BgFailure): BgError {
    this.status.set('failed');
    this.failure.set(f);
    return new BgError(f);
  }
}
