// The one-time put-back records: which tab and frame a selection came from, under the random id Morph holds. They
// hold no content (a tab, a frame and an expiry time) and live in the extension's IndexedDB, not in worker memory:
// the worker may sleep between the click and the put-back. An id is taken once.
import { KV, openDb, transact, wrap } from "./db.ts";
import { PUTBACK_TTL_MS } from "./protocol.ts";

const KEY = "putbacks";
/** More than this many open put-backs at once: the oldest are dropped. */
export const MAX_PUTBACKS = 20;

export interface PutbackRecord {
  tabId: number;
  windowId: number;
  frameId: number;
  /** When the record stops being valid (ms). */
  until: number;
}

export interface PutbackStore {
  put(id: string, target: Omit<PutbackRecord, "until">, until?: number): Promise<void>;
  /** The record, once: deleted by the first take (an expired one is deleted and not returned). */
  take(id: string): Promise<PutbackRecord | undefined>;
  /** Puts a taken record back (the attempt was refused before anything was written). */
  restore(id: string, record: PutbackRecord): Promise<void>;
  discard(id: string): Promise<void>;
}

const isInt = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);

/** Keeps only well-formed, unexpired records; anything unexpected in storage is dropped. */
export function normalizePutbacks(raw: unknown, now: number): Record<string, PutbackRecord> {
  const out: Record<string, PutbackRecord> = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const [id, value] of Object.entries(raw)) {
    if (typeof value !== "object" || value === null) continue;
    const { tabId, windowId, frameId, until } = value as Record<string, unknown>;
    if (isInt(tabId) && isInt(windowId) && isInt(frameId) && typeof until === "number" && until > now)
      out[id] = { tabId, windowId, frameId, until };
  }
  return out;
}

export function createPutbackStore(factory?: IDBFactory, now: () => number = Date.now): PutbackStore {
  const db = openDb(factory);
  async function update<T>(change: (records: Record<string, PutbackRecord>) => T): Promise<T> {
    return transact(await db, KV, "readwrite", async (tx) => {
      const store = tx.objectStore(KV);
      const records = normalizePutbacks(await wrap(store.get(KEY)), now());
      const result = change(records);
      // Oldest expiry first out when there are too many.
      const ids = Object.keys(records).sort((a, b) => (records[a]?.until ?? 0) - (records[b]?.until ?? 0));
      for (const id of ids.slice(0, Math.max(0, ids.length - MAX_PUTBACKS))) {
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
        delete records[id];
      }
      await wrap(store.put(records, KEY));
      return result;
    });
  }
  return {
    put: (id, target, until = now() + PUTBACK_TTL_MS) =>
      update((records) => {
        records[id] = { ...target, until };
      }),
    take: (id) =>
      update((records) => {
        const record = Object.hasOwn(records, id) ? records[id] : undefined;
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
        delete records[id];
        return record;
      }),
    restore: (id, record) =>
      update((records) => {
        records[id] = record;
      }),
    discard: (id) =>
      update((records) => {
        // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
        delete records[id];
      }),
  };
}
