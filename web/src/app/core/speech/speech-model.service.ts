import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Connection, blocker } from '../offline/offline';
import { DownloadFailure, ModelDownloadError, ModelStatus, SPEECH_CACHE, SPEECH_MODELS, SpeechModel, classifyFailure, looksLikeNotInstalled, modelById, modelFileUrl, modelProgress } from './speech-models';

export interface ModelState { status: ModelStatus; savedBytes: number; failure: DownloadFailure | null }
const EMPTY: ModelState = { status: 'missing', savedBytes: 0, failure: null };

/**
 * Saves the speech models in the browser's Cache API, only when the visitor asks. The files come from this site's own
 * /models/ folder (never from another site) and stay on the device, so transcribing works offline afterwards.
 */
@Injectable({ providedIn: 'root' })
export class SpeechModelService {
  private readonly win = inject(DOCUMENT).defaultView!;
  private readonly aborts = new Map<string, AbortController>();

  readonly models = SPEECH_MODELS;
  /** Whether this browser can save models at all: it needs the Cache API and WebAssembly. */
  readonly supported = typeof this.win.caches !== 'undefined' && typeof this.win.WebAssembly !== 'undefined';
  readonly states = signal<Record<string, ModelState>>({});
  /** False until the saved files have been looked for once, so the page does not claim "not downloaded" before it knows. */
  readonly checked = signal(false);
  /** Set when a data saver or slow connection asks for confirmation before a download. */
  readonly saverPending = signal<string | null>(null);
  readonly anyReady = computed(() => Object.values(this.states()).some((s) => s.status === 'ready'));
  readonly readyBytes = computed(() => this.models.filter((m) => this.state(m.id).status === 'ready').reduce((n, m) => n + m.bytes, 0));

  state(id: string): ModelState { return this.states()[id] ?? EMPTY; }
  progress(id: string): number { const m = modelById(id); return m ? modelProgress(m, this.state(id).savedBytes) : 0; }

  private patch(id: string, p: Partial<ModelState>): void {
    this.states.update((s) => ({ ...s, [id]: { ...(s[id] ?? EMPTY), ...p } }));
  }

  /** Looks in the cache for each model's files. A model that is downloading keeps its state. */
  async refresh(): Promise<void> {
    if (!this.supported) { this.checked.set(true); return; }
    try {
      const cache = await this.win.caches.open(SPEECH_CACHE);
      for (const m of this.models) {
        if (this.state(m.id).status === 'downloading') continue;
        const have = await Promise.all(m.files.map((f) => cache.match(modelFileUrl(m, f.path)).then((r) => !!r, () => false)));
        const ready = have.every(Boolean);
        this.patch(m.id, ready ? { status: 'ready', savedBytes: m.bytes, failure: null } : { status: this.state(m.id).status === 'failed' ? 'failed' : 'missing', savedBytes: 0 });
      }
    } catch { /* storage not available: the models stay "not downloaded" */ }
    this.checked.set(true);
  }

  /** `force` skips the data saver question. Resolves when the model is saved or the attempt failed; the state says which. */
  async download(id: string, force = false): Promise<void> {
    const m = modelById(id);
    if (!m || this.state(id).status === 'downloading') return;
    this.saverPending.set(null);
    if (!this.supported) { this.patch(id, { status: 'failed', failure: 'unsupported' }); return; }
    this.patch(id, { status: 'downloading', savedBytes: 0, failure: null }); // before the first await, so a double click cannot start two
    const ctrl = new AbortController();
    this.aborts.set(id, ctrl);
    try {
      const est = await this.win.navigator.storage?.estimate?.().catch(() => undefined);
      const conn = (this.win.navigator as Navigator & { connection?: Connection }).connection;
      const why = blocker(m.bytes, est?.usage !== undefined && est?.quota !== undefined ? { usage: est.usage, quota: est.quota } : {}, force ? undefined : conn);
      if (why === 'storage') throw new ModelDownloadError('storage');
      if (why === 'saver') { this.patch(id, { status: 'missing', savedBytes: 0 }); this.saverPending.set(id); return; }
      await this.saveAll(m, ctrl.signal);
      this.patch(id, { status: 'ready', savedBytes: m.bytes, failure: null });
    } catch (e) {
      if (ctrl.signal.aborted) { this.patch(id, { status: 'missing', savedBytes: 0, failure: null }); await this.refresh(); }
      else this.patch(id, { status: 'failed', failure: classifyFailure(e) });
    } finally {
      this.aborts.delete(id);
    }
  }

  cancel(id: string): void { this.aborts.get(id)?.abort(); }

  private async saveAll(m: SpeechModel, signal: AbortSignal): Promise<void> {
    const cache = await this.win.caches.open(SPEECH_CACHE);
    let saved = 0;
    for (const f of m.files) {
      const url = modelFileUrl(m, f.path);
      if (await cache.match(url)) { saved += f.size; this.patch(m.id, { savedBytes: saved }); continue; } // kept from an earlier attempt
      let res: Response;
      try { res = await this.win.fetch(url, { signal, credentials: 'omit' }); }
      catch (e) { throw signal.aborted ? e : new ModelDownloadError('interrupted'); }
      if (!res.ok || !res.body) throw new ModelDownloadError(classifyFailure(null, res.status));
      if (looksLikeNotInstalled(res.headers.get('content-type'), f.path)) throw new ModelDownloadError('not-installed');
      const parts: Uint8Array<ArrayBuffer>[] = [];
      let got = 0;
      const reader = res.body.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value as Uint8Array<ArrayBuffer>);
          got += value.length;
          this.patch(m.id, { savedBytes: saved + got });
        }
      } catch (e) { throw signal.aborted ? e : new ModelDownloadError('interrupted'); }
      if (got !== f.size) throw new ModelDownloadError('corrupt');
      try {
        await cache.put(url, new Response(new Blob(parts), { headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream', 'content-length': String(got) } }));
      } catch (e) { throw new ModelDownloadError(classifyFailure(e)); }
      saved += got;
    }
  }

  /** Deletes the saved files of one model. */
  async remove(id: string): Promise<void> {
    const m = modelById(id);
    if (!m || !this.supported || this.state(id).status === 'downloading') return;
    try {
      const cache = await this.win.caches.open(SPEECH_CACHE);
      await Promise.all(m.files.map((f) => cache.delete(modelFileUrl(m, f.path))));
    } catch { /* nothing to delete */ }
    this.patch(id, { status: 'missing', savedBytes: 0, failure: null });
    await this.refresh();
  }
}
