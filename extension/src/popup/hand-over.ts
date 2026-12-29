// The popup hands content to Morph like the worker does: into the one-time store first, then Morph opens with the id
// (and the tool name) in its address. The worker cannot do it: messages to it are JSON, which holds no image.
import { openUrl, type Opened } from "../open.ts";
import type { Stored } from "../payload.ts";
import type { OpenIn } from "../settings.ts";
import type { PayloadStore } from "../store.ts";

export interface HandOverDeps {
  store: Pick<PayloadStore, "put" | "discard">;
  newId(): string;
  morphOrigin: string;
  open(url: string, openIn: OpenIn, tabId: number | undefined): Promise<Opened>;
  /** Tells the worker that content waits, so that it deletes it on time (clean-up.ts). Not waited for. */
  stored(): void;
  /** Puts the tool among the recent ones (its name only). */
  remember(tool: string): Promise<void>;
}

/**
 * Writes before it opens, because the browser closes the popup as soon as the side panel shows. A click in a page counts
 * for about five seconds and 25 MB take a fraction of one; after that the browser refuses the panel and a tab opens.
 * When Morph never takes the content, the worker deletes it when it expires, or at its next start.
 */
export async function handOver(
  stored: Stored,
  openIn: OpenIn,
  tabId: number | undefined,
  deps: HandOverDeps,
): Promise<void> {
  const id = deps.newId();
  const { tool } = stored;
  const record: Stored = openIn === "panel" && tabId !== undefined ? { ...stored, panelTabId: tabId } : stored;
  try {
    await Promise.all([
      deps.store.put(id, record).then(() => {
        deps.stored();
      }),
      tool === undefined ? undefined : deps.remember(tool).catch(() => undefined),
    ]);
    await deps.open(openUrl(deps.morphOrigin, id, tool), openIn, tabId);
  } catch (error) {
    // Nothing opened, so nobody will ever take this id: do not keep the content.
    await deps.store.discard(id).catch(() => undefined);
    throw error;
  }
}
