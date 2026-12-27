import { Injectable, computed, inject, signal } from '@angular/core';
import { FileHandoff } from '../files/file-handoff';
import { ExtensionBridge } from './extension-bridge';
import { Handoff } from '../handoff/handoff';
import { StatsService } from '../stats/stats.service';
import { DetectKind } from '../detect/detect';
import { Arrival, MAX_TEXT_BYTES, PutbackError, sizeBand } from './extension-protocol';
import { Target } from './tool-map';

/** What came from the page, kept in this tab's memory only (never in the address, local storage or IndexedDB). */
export interface Held {
  kind: 'text' | 'image';
  text?: string;
  file?: File;
  name: string;
  mime: string;
  size: number;
  host?: string;
  /** Set when the text is the address of the page or of a link (the extension's QR entries): the banner says so instead of "Selection". */
  via?: 'page' | 'link';
  /** The tool it was handed to; null while the person still has to pick one. */
  opened: Target | null;
  /** Text that was selected in an editable field of the page: the one-time id to write a result back, and the extension that gave it. In memory only. */
  putback?: { id: string; extId: string };
}

/** Where "Put result back" is. `error` means nothing was written. */
export type PutbackStatus = { s: 'idle' } | { s: 'sending' } | { s: 'done' } | { s: 'error'; error: PutbackError };

/**
 * The content that arrived from the browser extension. The banner shows what it is; "Choose another tool" and the picker
 * on the Open page hand the same content to a tool. It is forgotten on Dismiss (on the Open page, while it waits for a tool, Dismiss closes only the banner), when the
 * person leaves for another tool, or when something newer arrives, on the Open page or in the tool that has this.
 */
@Injectable({ providedIn: 'root' })
export class ExtensionArrival {
  private readonly handoff = inject(Handoff);
  private readonly files = inject(FileHandoff);
  private readonly stats = inject(StatsService);
  private readonly bridge = inject(ExtensionBridge);
  private readonly _held = signal<Held | null>(null);
  readonly held = this._held.asReadonly();
  /** Set when the banner was closed while the content still waits for a tool on the Open page: the content stays, the banner goes. */
  private readonly _bannerClosed = signal(false);
  readonly bannerClosed = this._bannerClosed.asReadonly();
  readonly active = computed(() => this._held() !== null);
  private readonly _putback = signal<PutbackStatus>({ s: 'idle' });
  readonly putbackStatus = this._putback.asReadonly();

  /** `extId`: the extension that gave the content; a put-back goes to it and to no other. */
  receive(a: Arrival, extId?: string): Held {
    this._putback.set({ s: 'idle' });
    this._bannerClosed.set(false);
    const h: Held = a.kind === 'text'
      ? { kind: 'text', text: a.text, name: '', mime: 'text/plain', size: a.text.length, host: a.host, opened: null, ...(a.via ? { via: a.via } : {}), ...(a.putback && extId ? { putback: { id: a.putback, extId } } : {}) }
      : { kind: 'image', file: new File([a.bytes], a.name, { type: a.mime }), name: a.name, mime: a.mime, size: a.bytes.length, host: a.host, opened: null };
    this._held.set(h);
    return h;
  }

  /** Hands the content to a tool. `replace` swaps the current history entry (used from the Open page, which is not worth going back to). */
  open(target: Target, replace = false, suggested?: DetectKind): boolean {
    const h = this._held();
    if (!h) return false;
    const ok = h.kind === 'text'
      ? this.handoff.send(h.text ?? '', { tool: target.tool, label: target.tool, mode: target.mode }, replace, MAX_TEXT_BYTES, this)
      : this.sendFile(h, target, replace);
    if (!ok) return false;
    this._held.set({ ...h, opened: target });
    this._bannerClosed.set(false);
    // Content-free: the tool, the kind (text or the image type) and a size band, never the host or the content.
    // When the person took the tool Morph suggested, the converter also names the kind of guess (`json`, `csv`...), never what it was about.
    void this.stats.record({ tool: target.tool, converter: suggested ? `extension-suggest-${suggested}` : 'extension-handoff', inputExt: h.kind === 'text' ? 'txt' : h.mime.slice(6), sizeBytes: sizeBand(h.size) });
    return true;
  }

  private sendFile(h: Held, target: Target, replace: boolean): boolean {
    if (!h.file) return false;
    this.files.hold([h.file]);
    return this.files.send(target.tool, target.mode, replace, this);
  }

  /**
   * Writes `text` (the tool's current result) into the field the selection came from. The id works once: after an answer other than
   * "go back to that tab" it is gone, so the button disappears. Nothing is written unless the extension says `ok`.
   */
  async putBack(text: string): Promise<void> {
    const h = this._held();
    const pb = h?.putback;
    if (!h || !pb || !text || this._putback().s === 'sending') return;
    if (text.length > MAX_TEXT_BYTES || (text.length * 3 > MAX_TEXT_BYTES && new TextEncoder().encode(text).length > MAX_TEXT_BYTES)) {
      this._putback.set({ s: 'error', error: 'too_large' });
      return;
    }
    this._putback.set({ s: 'sending' });
    const r = await this.bridge.putBack(pb.extId, pb.id, text);
    const error: PutbackError | null = r.status === 'no-extension' ? 'unsupported' : r.parsed.ok ? null : r.parsed.error;
    // A refusal to act while another tab is in front keeps the id; every other answer uses it up.
    if (error !== 'inactive' && error !== 'too_large') this.forgetPutback(pb.id);
    if (error) { this._putback.set({ s: 'error', error }); return; }
    this._putback.set({ s: 'done' });
    // Content-free, like the handoff: the tool, the kind and a size band.
    void this.stats.record({ tool: h.opened?.tool ?? 'open', converter: 'extension-putback', inputExt: 'txt', sizeBytes: sizeBand(text.length) });
  }

  private forgetPutback(id: string): void {
    const now = this._held();
    if (now?.putback?.id === id) this._held.set({ ...now, putback: undefined });
  }

  /** Closes the banner on the Open page. The list of tools under it still needs the content, which is forgotten when the page is left. */
  closeBanner(): void {
    if (this._held()) this._bannerClosed.set(true);
  }

  /**
   * Something newer takes the place of this content, also when a tool has it already: "Put result back" must never write what a tool
   * makes of the newer file or text into the page this came from. Unlike `dismiss` this leaves what was just handed over alone.
   */
  supersede(): void {
    const h = this._held();
    if (!h) return;
    if (h.file && this.files.held()[0] === h.file) return; // `open` holds its own picture on the way to the tool
    this._held.set(null);
    this._putback.set({ s: 'idle' });
  }

  /**
   * Hides the chip and forgets what is held, plus anything not yet taken by a tool. Content that a tool already took
   * stays in that tool's own fields (the tools have no "clear" the banner can call); leaving the tool clears it.
   */
  dismiss(): void {
    const h = this._held();
    this._held.set(null);
    this._putback.set({ s: 'idle' });
    if (h?.kind === 'text') this.handoff.discard();
    if (h?.kind === 'image') this.files.clear();
  }
}
