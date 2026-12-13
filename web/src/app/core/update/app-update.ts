import { Injectable, signal } from '@angular/core';
import { SwUpdate, VersionEvent } from '@angular/service-worker';

const CHECK_EVERY_MS = 60 * 60 * 1000;
const MIN_GAP_MS = 10 * 60 * 1000;

/** Tells the user when a newer version of Morph has been downloaded, and lets them switch to it. */
@Injectable({ providedIn: 'root' })
export class AppUpdate {
  /** A new version is downloaded and waiting. */
  readonly ready = signal(false);
  /** The installed copy is damaged and must be reloaded. */
  readonly broken = signal(false);
  private lastCheck = Date.now();
  private checking = false;
  private started = false;

  constructor(private readonly sw: SwUpdate) {}

  start() {
    if (this.started || !this.sw.isEnabled) return;
    this.started = true;
    this.sw.versionUpdates.subscribe((e: VersionEvent) => {
      if (e.type === 'VERSION_READY') this.ready.set(true);
    });
    this.sw.unrecoverable.subscribe(() => this.broken.set(true));
    // A long-open app (an installed one can stay open for days) still learns about new versions.
    setInterval(() => void this.check(), CHECK_EVERY_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - this.lastCheck > MIN_GAP_MS) void this.check();
    });
  }

  async check(): Promise<void> {
    if (this.checking || !this.sw.isEnabled) return;
    this.checking = true;
    this.lastCheck = Date.now();
    try {
      await this.sw.checkForUpdate();
    } catch {
      /* offline or the server is unreachable: try again later */
    } finally {
      this.checking = false;
    }
  }

  /** Switches to the new version by reloading the page. */
  async apply(): Promise<void> {
    try {
      await this.sw.activateUpdate();
    } catch {
      /* reloading still fetches the newest files */
    }
    location.reload();
  }

  dismiss() {
    this.ready.set(false);
  }
}
