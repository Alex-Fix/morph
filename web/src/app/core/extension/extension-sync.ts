import { Injectable, effect, inject } from '@angular/core';
import { ToolPrefs } from '../tools/tool-prefs';
import { ExtensionBridge } from './extension-bridge';

/** Wait this long after the last change before telling the extension (a burst of stars is one message). */
export const SYNC_DELAY_MS = 1500;

/**
 * Keeps the extension's context menu in step with the pinned and recent tools (docs/design/2026-12-22-extension-sync.md).
 * Only tool ids go over, never content, and only to an extension Morph accepts; with none installed nothing is sent.
 */
@Injectable({ providedIn: 'root' })
export class ExtensionSync {
  private readonly bridge = inject(ExtensionBridge);
  private readonly prefs = inject(ToolPrefs);
  private last = '';

  constructor() {
    effect((onCleanup) => {
      const pinned = this.prefs.favorites();
      const recent = this.prefs.recent();
      if (!this.bridge.available) return;
      const key = JSON.stringify([pinned, recent]);
      if (key === this.last) return;
      const timer = setTimeout(() => {
        this.last = key;
        void this.bridge.syncTools(pinned, recent);
      }, SYNC_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
