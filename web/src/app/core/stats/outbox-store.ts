import { StatsEvent } from './stats-event';

export interface OutboxStore {
  add(event: StatsEvent): Promise<void>;
  peek(limit: number): Promise<StatsEvent[]>;
  remove(eventIds: string[]): Promise<void>;
  count(): Promise<number>;
  clear(): Promise<void>;
}

export class InMemoryOutboxStore implements OutboxStore {
  private readonly items = new Map<string, StatsEvent>();
  async add(e: StatsEvent) { this.items.set(e.eventId, e); }
  async peek(limit: number) { return [...this.items.values()].slice(0, limit); }
  async remove(ids: string[]) { ids.forEach((id) => this.items.delete(id)); }
  async count() { return this.items.size; }
  async clear() { this.items.clear(); }
}

const DB = 'morph-stats';
const STORE = 'outbox';
const MAX_QUEUED = 5000;

/** Survives reloads and offline sessions. Drops the oldest events past MAX_QUEUED. */
export class IndexedDbOutboxStore implements OutboxStore {
  private db?: Promise<IDBDatabase>;

  private open(): Promise<IDBDatabase> {
    return (this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'eventId' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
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
    await this.tx('readwrite', (s) => s.put(event));
    const over = (await this.count()) - MAX_QUEUED;
    if (over > 0) {
      const oldest = await this.peek(over);
      await this.remove(oldest.map((e) => e.eventId));
    }
  }
  async peek(limit: number) {
    return this.tx('readonly', (s) => s.getAll(undefined, limit)) as Promise<StatsEvent[]>;
  }
  async remove(ids: string[]) {
    const db = await this.open();
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      ids.forEach((id) => t.objectStore(STORE).delete(id));
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  }
  count() {
    return this.tx('readonly', (s) => s.count());
  }
  async clear() {
    await this.tx('readwrite', (s) => s.clear());
  }
}
