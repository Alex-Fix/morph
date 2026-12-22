import { Injectable, InjectionToken, inject } from '@angular/core';
import { EXTENSION_IDS } from './extension-ids';
import { Parsed, PutbackParsed, isPresenceAnswer, pingRequest, putbackRequest, toolsRequest, requestFor, validatePutbackResponse, validateResponse } from './extension-protocol';
import { SHARED_LOAD, holdsSharedText } from './shared-load';

/** The part of `chrome.runtime` that Morph uses. Absent on pages that are not in the extension's `externally_connectable`. */
export interface ChromeRuntime {
  sendMessage(extensionId: string, message: unknown, callback: (response?: unknown) => void): void;
  lastError?: { message?: string } | undefined;
}

/** Override in tests with a stand-in. */
export const CHROME_RUNTIME = new InjectionToken<ChromeRuntime | null>('CHROME_RUNTIME', {
  providedIn: 'root',
  factory: () => {
    const rt = (globalThis as { chrome?: { runtime?: Partial<ChromeRuntime> } }).chrome?.runtime;
    return typeof rt?.sendMessage === 'function' ? (rt as ChromeRuntime) : null;
  },
});

/** `extId` is the extension that answered with content (a later put-back goes to that one). */
export type TakeResult = { status: 'no-extension' } | { status: 'answered'; parsed: Parsed; extId?: string };
export type PutbackResult = { status: 'no-extension' } | { status: 'answered'; parsed: PutbackParsed };

const TIMEOUT_MS = 8000;

/**
 * Everything Morph says to the extension goes through here. The content it gives goes into memory only. On a page that was loaded
 * with shared text in its address no message is sent at all, because the browser would add that address to it (`SHARED_LOAD`).
 */
@Injectable({ providedIn: 'root' })
export class ExtensionBridge {
  private readonly runtime = inject(CHROME_RUNTIME, { optional: true });
  private readonly ids = inject(EXTENSION_IDS);

  /** True when nothing may be sent for the rest of this page load; every request then ends as if no extension were there. */
  readonly silent = inject(SHARED_LOAD);

  get available(): boolean { return this.runtime !== null && this.ids.length > 0; }

  /**
   * Tries each accepted extension id in order. The first positive answer (content) or definite failure (too large,
   * unreadable, unsupported) wins. A `gone` answer only means that this extension has no such id, which is also what
   * the wrong one of two installed extensions says, so the next id is tried; `gone` is returned only when no extension
   * answered with content, and `no-extension` when none answered at all.
   */
  async take(id: string): Promise<TakeResult> {
    const rt = this.runtime;
    if (!rt) return { status: 'no-extension' };
    let gone: TakeResult | null = null;
    for (const extId of this.ids) {
      const answer = await this.ask(rt, extId, requestFor(id));
      if (answer === undefined) continue;
      const parsed = validateResponse(answer);
      if (!parsed.ok && parsed.error === 'gone') { gone ??= { status: 'answered', parsed }; continue; }
      return parsed.ok ? { status: 'answered', parsed, extId } : { status: 'answered', parsed };
    }
    return gone ?? { status: 'no-extension' };
  }

  /**
   * Asks the extension that handed over the text to write `text` into the field it came from, with the one-time id that came
   * with it. Only that extension is asked. The text goes to the extension on this device and nowhere else.
   */
  async putBack(extId: string, id: string, text: string): Promise<PutbackResult> {
    const rt = this.runtime;
    if (!rt || !this.ids.includes(extId)) return { status: 'no-extension' };
    const answer = await this.ask(rt, extId, putbackRequest(id, text));
    return answer === undefined ? { status: 'no-extension' } : { status: 'answered', parsed: validatePutbackResponse(answer) };
  }

  /**
   * Tells every accepted extension which tools are pinned and recent (ids only, never content). Fire and forget: an
   * extension that is not installed, or an older one that does not know the message, is simply not heard from.
   */
  async syncTools(pinned: readonly string[], recent: readonly string[]): Promise<void> {
    const rt = this.runtime;
    if (!rt) return;
    const message = toolsRequest(pinned, recent);
    await Promise.all(this.ids.map((extId) => this.ask(rt, extId, message)));
  }

  /** Whether an accepted extension answers a content-free ping. True as soon as one does; false once all have failed or timed out. */
  isPresent(): Promise<boolean> {
    const rt = this.runtime;
    if (!rt) return Promise.resolve(false);
    return new Promise((resolve) => {
      const asked = this.ids.map(async (extId) => { if (isPresenceAnswer(await this.ask(rt, extId, pingRequest()))) resolve(true); });
      void Promise.all(asked).then(() => resolve(false));
    });
  }

  /** The only place that sends. The response, or undefined when this extension is not there (error, no answer, timeout) or must not be asked. */
  private ask(rt: ChromeRuntime, extId: string, message: unknown): Promise<unknown> {
    // The browser also passes the current address (`sender.tab.url`).
    if (this.silent || holdsSharedText(globalThis.location?.search ?? '')) return Promise.resolve(undefined);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(undefined), TIMEOUT_MS);
      const done = (v: unknown) => { clearTimeout(timer); resolve(v); };
      try {
        rt.sendMessage(extId, message, (response) => {
          // Reading lastError marks it as handled; without it the browser logs "Unchecked runtime.lastError".
          const failed = rt.lastError;
          done(failed ? undefined : response ?? undefined);
        });
      } catch {
        done(undefined);
      }
    });
  }
}
