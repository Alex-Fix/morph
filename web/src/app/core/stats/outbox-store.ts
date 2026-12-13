import { StatsEvent } from './stats-event';

export interface OutboxStore {
  add(event: StatsEvent): Promise<void>;
  peek(limit: number): Promise<StatsEvent[]>;
  remove(eventIds: string[]): Promise<void>;
  count(): Promise<number>;
  clear(): Promise<void>;
}

const byAge = (a: StatsEvent, b: StatsEvent) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0);

export class InMemoryOutboxStore implements OutboxStore {
  private readonly items = new Map<string, StatsEvent>();
  async add(e: StatsEvent) { this.items.set(e.eventId, e); }
  async peek(limit: number) { return [...this.items.values()].sort(byAge).slice(0, limit); }
  async remove(ids: string[]) { ids.forEach((id) => this.items.delete(id)); }
  async count() { return this.items.size; }
  async clear() { this.items.clear(); }
}

const DB = 'morph-stats';
const STORE = 'outbox';
const BY_TIME = 'occurredAt';
const MAX_QUEUED = 5000;

/**
 * Survives reloads and offline sessions. Events are read oldest first (by occurredAt) and, past `maxQueued`,
 * the oldest are dropped. Adding and trimming happen in one transaction so several tabs cannot over- or under-trim.
 */
export class IndexedDbOutboxStore implements OutboxStore {
  private db?: Promise<IDBDatabase>;

  constructor(
    private readonly maxQueued = MAX_QUEUED,
    private readonly dbName = DB,
  ) {}

  private open(): Promise<IDBDatabase> {
    if (this.db) return this.db;
    const opening: Promise<IDBDatabase> = new Promise((resolve, reject) => {
      let settled = false;
      const req = indexedDB.open(this.dbName, 2);
      req.onupgradeneeded = () => {
        const store = req.result.objectStoreNames.contains(STORE)
          ? req.transaction!.objectStore(STORE)
          : req.result.createObjectStore(STORE, { keyPath: 'eventId' });
        if (!store.indexNames.contains(BY_TIME)) store.createIndex(BY_TIME, BY_TIME);
      };
      req.onsuccess = () => {
        // A blocked open already failed; do not keep an unused connection that would hold up later upgrades.
        if (settled) return req.result.close();
        // Let a newer version of the app (in another tab) upgrade the database instead of waiting for this tab.
        req.result.onversionchange = () => {
          req.result.close();
          if (this.db === opening) this.db = undefined;
        };
        resolve(req.result);
      };
      // Another tab still runs an older build and holds the old database open: fail now (stats retry later) instead of hanging.
      req.onblocked = () => {
        settled = true;
        if (this.db === opening) this.db = undefined;
        reject(new Error('IndexedDB upgrade blocked by another tab'));
      };
      req.onerror = () => {
        settled = true;
        if (this.db === opening) this.db = undefined; // do not cache a failed open; the next call tries again
        reject(req.error);
      };
    });
    this.db = opening;
    return opening;
  }

  private async tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.open();
    return new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async add(event: StatsEvent) {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      const store = t.objectStore(STORE);
      store.put(event);
      store.count().onsuccess = (ev) => {
        let over = (ev.target as IDBRequest<number>).result - this.maxQueued;
        if (over <= 0) return;
        const cursor = store.index(BY_TIME).openKeyCursor();
        cursor.onsuccess = () => {
          const c = cursor.result;
          if (!c || over-- <= 0) return;
          store.delete(c.primaryKey);
          c.continue();
        };
      };
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  async peek(limit: number) {
    const db = await this.open();
    return new Promise<StatsEvent[]>((resolve, reject) => {
      const out: StatsEvent[] = [];
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).index(BY_TIME).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c || out.length >= limit) return resolve(out);
        out.push(c.value as StatsEvent);
        c.continue();
      };
      req.onerror = () => reject(req.error);
    });
  }
  async remove(ids: string[]) {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      ids.forEach((id) => t.objectStore(STORE).delete(id));
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  count() {
    return this.tx('readonly', (s) => s.count());
  }
  async clear() {
    await this.tx('readwrite', (s) => s.clear());
  }
}
