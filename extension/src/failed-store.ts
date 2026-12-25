// One-time ids that Morph asked for and got nothing useful for ("no longer available", a blocked page...). A side panel
// that still shows such an answer has nothing to keep, so "open Morph" may load the home page there. Ids only, the last
// few, in the extension's IndexedDB: the worker may have slept since the answer, and the popup asks as well.
import { KV, openDb, transact, wrap } from "./db.ts";
import { ID_PATTERN } from "./protocol.ts";

const KEY = "failed";
export const MAX_FAILED = 20;

const idsIn = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string" && ID_PATTERN.test(id)) : [];

export async function noteFailed(id: string): Promise<void> {
  const db = await openDb();
  try {
    await transact(db, KV, "readwrite", async (tx) => {
      const store = tx.objectStore(KV);
      const ids = idsIn(await wrap(store.get(KEY))).filter((known) => known !== id);
      await wrap(store.put([id, ...ids].slice(0, MAX_FAILED), KEY));
    });
  } finally {
    db.close();
  }
}

export async function wasFailed(id: string): Promise<boolean> {
  const db = await openDb();
  try {
    return await transact(db, KV, "readonly", async (tx) =>
      idsIn(await wrap(tx.objectStore(KV).get(KEY))).includes(id),
    );
  } finally {
    db.close();
  }
}
