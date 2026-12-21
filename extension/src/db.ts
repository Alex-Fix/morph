// The extension's own IndexedDB (one database, two stores). IndexedDB needs no extension permission and works in the
// service worker and in the extension pages alike, so the settings page, the popup and the worker share it.
export const DB_NAME = "morph-extension";
const DB_VERSION = 1;
export const PAYLOADS = "payloads";
export const KV = "kv";

export function openDb(factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PAYLOADS)) db.createObjectStore(PAYLOADS);
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
    };
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("indexedDB.open failed"));
    };
  });
}

/** Runs `work` in one transaction and resolves with its result once the transaction has committed. */
export function transact<T>(
  db: IDBDatabase,
  stores: string | string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction) => Promise<T> | T,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result: T;
    tx.oncomplete = () => {
      resolve(result);
    };
    tx.onerror = () => {
      reject(tx.error ?? new Error("transaction failed"));
    };
    tx.onabort = () => {
      reject(tx.error ?? new Error("transaction aborted"));
    };
    Promise.resolve(work(tx)).then(
      (value) => {
        result = value;
      },
      (error: unknown) => {
        reject(error instanceof Error ? error : new Error("transaction work failed"));
        try {
          tx.abort();
        } catch {
          // already finished
        }
      },
    );
  });
}

export function wrap<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result);
    };
    request.onerror = () => {
      reject(request.error ?? new Error("request failed"));
    };
  });
}
