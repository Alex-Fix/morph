// The one-time payload store: put under a random id, taken once, gone after two minutes. IndexedDB in the worker,
// because storage.session holds at most 10 MB and an image may be 25 MB.
import { openDb, PAYLOADS, transact, wrap } from "./db.ts";
import type { Stored } from "./payload.ts";
import { PAYLOAD_TTL_MS } from "./protocol.ts";

interface Record_ {
  stored: Stored;
  at: number;
}

export interface PayloadStore {
  put(id: string, stored: Stored): Promise<void>;
  /** The payload, once. Deleted by the first take, expired or not, and also when the transaction fails. */
  take(id: string): Promise<Stored | undefined>;
  /** Whether a payload is still waiting for Morph (not taken, not expired). */
  has(id: string): Promise<boolean>;
  /** Deletes one payload (an open that failed), taken or not. */
  discard(id: string): Promise<void>;
  /**
   * Deletes everything past its lifetime. `onExpired` sees each deleted payload and its id. Returns how many were deleted
   * and in how many ms the next one expires (undefined: nothing is left).
   */
  sweep(onExpired?: (stored: Stored, id: string) => void): Promise<{ removed: number; next: number | undefined }>;
}

export function createPayloadStore(factory?: IDBFactory, now: () => number = Date.now): PayloadStore {
  const db = openDb(factory);
  return {
    async put(id, stored) {
      const record: Record_ = { stored, at: now() };
      await transact(await db, PAYLOADS, "readwrite", (tx) => wrap(tx.objectStore(PAYLOADS).put(record, id)));
    },
    async discard(id) {
      await transact(await db, PAYLOADS, "readwrite", (tx) => wrap(tx.objectStore(PAYLOADS).delete(id)));
    },
    async has(id) {
      const record = (await transact(await db, PAYLOADS, "readonly", (tx) =>
        wrap(tx.objectStore(PAYLOADS).get(id)),
      )) as Record_ | undefined;
      return record !== undefined && now() - record.at <= PAYLOAD_TTL_MS;
    },
    async take(id) {
      const database = await db;
      try {
        return await transact(database, PAYLOADS, "readwrite", async (tx) => {
          const store = tx.objectStore(PAYLOADS);
          const record = (await wrap(store.get(id))) as Record_ | undefined;
          if (record === undefined) return undefined;
          await wrap(store.delete(id));
          return now() - record.at <= PAYLOAD_TTL_MS ? record.stored : undefined;
        });
      } catch {
        // An aborted transaction rolls the delete back. The id is one-time, so the row must not survive: delete it
        // again on its own, and answer as if it were gone.
        await transact(database, PAYLOADS, "readwrite", (tx) => wrap(tx.objectStore(PAYLOADS).delete(id))).catch(
          () => undefined,
        );
        return undefined;
      }
    },
    async sweep(onExpired) {
      return transact(await db, PAYLOADS, "readwrite", async (tx) => {
        const store = tx.objectStore(PAYLOADS);
        const keys = await wrap(store.getAllKeys());
        let removed = 0;
        let next: number | undefined;
        for (const key of keys) {
          const record = (await wrap(store.get(key))) as Record_ | undefined;
          if (record === undefined || now() - record.at > PAYLOAD_TTL_MS) {
            await wrap(store.delete(key));
            removed++;
            if (record !== undefined) onExpired?.(record.stored, key as string);
          } else {
            next = Math.min(next ?? Infinity, record.at + PAYLOAD_TTL_MS - now());
          }
        }
        return { removed, next };
      });
    },
  };
}
