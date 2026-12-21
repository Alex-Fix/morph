import { Injectable, computed, inject, signal } from '@angular/core';
import { FileHandoff } from '../files/file-handoff';
import { Handoff } from '../handoff/handoff';
import { StatsService } from '../stats/stats.service';
import { Arrival, MAX_TEXT_BYTES, sizeBand } from './extension-protocol';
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
  /** The tool it was handed to; null while the person still has to pick one. */
  opened: Target | null;
}

/**
 * The content that arrived from the browser extension. The banner shows what it is; "Choose another tool" and the picker
 * on the Open page hand the same content to a tool. It is forgotten on Dismiss or when the person leaves for another tool.
 */
@Injectable({ providedIn: 'root' })
export class ExtensionArrival {
  private readonly handoff = inject(Handoff);
  private readonly files = inject(FileHandoff);
  private readonly stats = inject(StatsService);
  private readonly _held = signal<Held | null>(null);
  readonly held = this._held.asReadonly();
  readonly active = computed(() => this._held() !== null);

  receive(a: Arrival): Held {
    const h: Held = a.kind === 'text'
      ? { kind: 'text', text: a.text, name: '', mime: 'text/plain', size: a.text.length, host: a.host, opened: null }
      : { kind: 'image', file: new File([a.bytes], a.name, { type: a.mime }), name: a.name, mime: a.mime, size: a.bytes.length, host: a.host, opened: null };
    this._held.set(h);
    return h;
  }

  /** Hands the content to a tool. `replace` swaps the current history entry (used from the Open page, which is not worth going back to). */
  open(target: Target, replace = false): boolean {
    const h = this._held();
    if (!h) return false;
    const ok = h.kind === 'text'
      ? this.handoff.send(h.text ?? '', { tool: target.tool, label: target.tool, mode: target.mode }, replace, MAX_TEXT_BYTES)
      : this.sendFile(h, target, replace);
    if (!ok) return false;
    this._held.set({ ...h, opened: target });
    // Content-free: the tool, the kind (text or the image type) and a size band, never the host or the content.
    void this.stats.record({ tool: target.tool, converter: 'extension-handoff', inputExt: h.kind === 'text' ? 'txt' : h.mime.slice(6), sizeBytes: sizeBand(h.size) });
    return true;
  }

  private sendFile(h: Held, target: Target, replace: boolean): boolean {
    if (!h.file) return false;
    this.files.hold([h.file]);
    return this.files.send(target.tool, target.mode, replace);
  }

  /**
   * Hides the chip and forgets what is held, plus anything not yet taken by a tool. Content that a tool already took
   * stays in that tool's own fields (the tools have no "clear" the banner can call); leaving the tool clears it.
   */
  dismiss(): void {
    const h = this._held();
    this._held.set(null);
    if (h?.kind === 'text') this.handoff.discard();
    if (h?.kind === 'image') this.files.clear();
  }
}
