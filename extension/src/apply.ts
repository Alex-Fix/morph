// Applying the settings to the browser (context menu, toolbar button), one run at a time. Pure of browser globals: the
// real calls are passed in (background/index.ts), so the ordering is testable.
import { buildMenu, type MenuItem } from "./menus.ts";
import type { Settings, SyncedTools } from "./settings.ts";

export interface ApplyEnv {
  loadSettings(): Promise<Settings>;
  /** The tool ids Morph last sent. */
  loadSynced(): Promise<SyncedTools>;
  removeAllMenus(): Promise<void>;
  /** Creates one item; resolves with chrome.runtime.lastError's message (undefined when it worked). */
  createMenu(item: MenuItem): Promise<string | undefined>;
  applyToolbar(settings: Settings): Promise<void>;
  title(key: string, substitution?: string): string;
  log(message: string): void;
}

/** Duplicate ids are what two interleaved rebuilds produce; the queue prevents them, so one is not worth a log line. */
const EXPECTED_ERROR = /duplicate id/i;

/**
 * `applyAll(true)` rebuilds the menu and sets the toolbar; `applyAll(false)` only sets the toolbar. Calls are queued:
 * removeAll + create must not interleave with another rebuild (onInstalled, the worker's start and the settings page
 * can all ask at nearly the same time), and every create is awaited so errors are read where they happen.
 */
export function createApplier(env: ApplyEnv) {
  let chain: Promise<void> = Promise.resolve();

  async function run(menus: boolean): Promise<void> {
    const settings = await env.loadSettings();
    if (menus) {
      const synced = settings.syncTools ? await env.loadSynced().catch(() => undefined) : undefined;
      await env.removeAllMenus();
      for (const item of buildMenu(settings, (key, substitution) => env.title(key, substitution), synced)) {
        const error = await env.createMenu(item);
        if (error !== undefined && !EXPECTED_ERROR.test(error)) env.log(`context menu "${item.id}": ${error}`);
      }
    }
    await env.applyToolbar(settings);
  }

  function applyAll(menus: boolean): Promise<void> {
    const result = chain.then(() => run(menus));
    chain = result.catch(() => undefined);
    return result;
  }

  return { applyAll };
}
