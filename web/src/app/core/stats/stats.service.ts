import { randomId } from '../platform/random-id';
import { DOCUMENT, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { APP_VERSION_VALUE } from '../version/app-version';
import { IndexedDbOutboxStore, OutboxStore } from './outbox-store';
import { errorKind, guardError } from './error-kind';
import { extensionOf, guardExtensions } from './known-ext';
import { StatsEvent, UsageReport } from './stats-event';

export const STATS_ENDPOINT = new InjectionToken<string>('STATS_ENDPOINT', { factory: () => '/api/stats' });
export const OUTBOX_STORE = new InjectionToken<OutboxStore>('OUTBOX_STORE', {
  factory: () => new IndexedDbOutboxStore(),
});
export const APP_VERSION = new InjectionToken<string>('APP_VERSION', { factory: () => APP_VERSION_VALUE });

const INSTALL_KEY = 'morph.installId';
const ENABLED_KEY = 'morph.statsEnabled';
const BATCH = 100;
/** The server looked at the event and refused it; retrying cannot help. */
const REJECTED = new Set([400, 422]);

/** Every event passes this when it is queued and when it is sent, so neither a tool nor an old event can put a name or content in the extensions or the error. */
const guard = (e: StatsEvent): StatsEvent => guardError(guardExtensions(e));

function readEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) !== 'off';
  } catch {
    return true;
  }
}

@Injectable({ providedIn: 'root' })
export class StatsService {
  private readonly store = inject(OUTBOX_STORE);
  private readonly endpoint = inject(STATS_ENDPOINT);
  private readonly appVersion = inject(APP_VERSION);
  private readonly win = inject(DOCUMENT).defaultView;
  private flushing = false;
  private readonly _enabled = signal(readEnabled());

  /** True unless the user switched statistics off. Stored on this device only. */
  readonly enabled = this._enabled.asReadonly();

  /**
   * Turn statistics on or off. Turning off also deletes everything queued and the anonymous install ID,
   * so nothing is sent afterwards and nothing links old events to this browser.
   */
  async setEnabled(value: boolean): Promise<void> {
    this._enabled.set(value);
    try {
      localStorage.setItem(ENABLED_KEY, value ? 'on' : 'off');
      if (!value) localStorage.removeItem(INSTALL_KEY);
    } catch {
      /* storage unavailable: the choice still applies for this session */
    }
    if (!value) {
      try {
        await this.store.clear();
      } catch {
        /* nothing to clear */
      }
    } else {
      void this.flush();
    }
  }

  /** Start flushing on startup and whenever the connection returns. */
  start(): void {
    this.win?.addEventListener('online', () => void this.flush());
    void this.flush();
  }

  /** Queue a usage event. Never throws: stats must not break a tool. */
  async record(report: UsageReport): Promise<void> {
    if (!this._enabled()) return;
    try {
      await this.store.add(this.toEvent(report));
      void this.flush();
    } catch {
      /* storage unavailable: drop the event */
    }
  }

  /**
   * Send queued events. Keeps them on network errors, 429, 5xx and other 4xx (config or proxy problems).
   * On 400/422 a multi-event batch is retried one event at a time, so only the rejected events are dropped.
   */
  async flush(): Promise<void> {
    if (!this._enabled() || this.flushing || this.win?.navigator.onLine === false) return;
    this.flushing = true;
    try {
      for (;;) {
        const batch = await this.store.peek(BATCH);
        if (batch.length === 0 || !this._enabled()) return;
        const status = await this.send(batch);
        if (status >= 200 && status < 300) {
          await this.store.remove(batch.map((e) => e.eventId));
        } else if (REJECTED.has(status)) {
          if (batch.length === 1) {
            await this.store.remove([batch[0].eventId]);
          } else if (!(await this.sendOneByOne(batch))) {
            return;
          }
        } else {
          return;
        }
      }
    } catch {
      /* offline or server down: retry later */
    } finally {
      this.flushing = false;
    }
  }

  /** Returns false when sending should stop (transient failure). */
  private async sendOneByOne(batch: StatsEvent[]): Promise<boolean> {
    for (const event of batch) {
      const status = await this.send([event]);
      if ((status >= 200 && status < 300) || REJECTED.has(status)) await this.store.remove([event.eventId]);
      else return false;
    }
    return true;
  }

  private async send(events: StatsEvent[]): Promise<number> {
    const res = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events: events.map(guard) }),
    });
    return res.status;
  }

  private toEvent(r: UsageReport): StatsEvent {
    const failed = r.error !== undefined;
    return guard({
      eventId: randomId(),
      installId: this.installId(),
      occurredAt: new Date().toISOString(),
      tool: r.tool,
      converter: r.converter,
      inputExt: r.inputExt,
      outputExt: r.outputExt,
      sizeBytes: Math.max(0, Math.round(r.sizeBytes)),
      status: failed ? 'error' : 'ok',
      errorType: failed ? errorKind(r.error) : undefined,
      appVersion: this.appVersion,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      locale: this.win?.navigator.language,
    });
  }

  private installId(): string {
    try {
      let id = localStorage.getItem(INSTALL_KEY);
      if (!id) localStorage.setItem(INSTALL_KEY, (id = randomId()));
      return id;
    } catch {
      return randomId();
    }
  }
}

export { extensionOf };
