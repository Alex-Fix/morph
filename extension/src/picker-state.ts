// Which tabs have a live region picker. The picker's message is only accepted from such a tab, once. Kept in the
// extension's IndexedDB (not in worker memory): the worker may be put to sleep while the person is still dragging.
import { KV, openDb, transact, wrap } from "./db.ts";

const KEY = "pickers";

/** Tab id to the time (ms) the picker stops being valid. Anything unexpected in storage is dropped. */
export function normalizePickers(raw: unknown, now: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const [tab, until] of Object.entries(raw)) {
    if (typeof until === "number" && Number.isFinite(until) && until > now) out[tab] = until;
  }
  return out;
}

async function update<T>(change: (pickers: Record<string, number>) => T, now: number): Promise<T> {
  const db = await openDb();
  try {
    return await transact(db, KV, "readwrite", async (tx) => {
      const store = tx.objectStore(KV);
      const pickers = normalizePickers(await wrap(store.get(KEY)), now);
      const result = change(pickers);
      await wrap(store.put(pickers, KEY));
      return result;
    });
  } finally {
    db.close();
  }
}

/** Records that a picker was put into the tab; valid until `until`. */
export async function armPicker(tabId: number, until: number, now = Date.now()): Promise<void> {
  await update((pickers) => {
    pickers[String(tabId)] = until;
  }, now);
}

/** True once for a tab with a live picker (and forgets it); false for any other tab or an expired picker. */
export async function takePicker(tabId: number, now = Date.now()): Promise<boolean> {
  return update((pickers) => {
    const live = Object.hasOwn(pickers, String(tabId));
    // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
    delete pickers[String(tabId)];
    return live;
  }, now);
}
