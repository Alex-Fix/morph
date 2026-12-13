import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IndexedDbOutboxStore, InMemoryOutboxStore, OutboxStore } from './outbox-store';
import { StatsEvent } from './stats-event';

let n = 0;
const ev = (minutesAgo: number): StatsEvent => ({
  eventId: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  installId: 'i',
  occurredAt: new Date(Date.UTC(2026, 11, 12, 12, 0) - minutesAgo * 60_000).toISOString(),
  tool: 'json', converter: 'pretty', inputExt: 'json', sizeBytes: 1, status: 'ok', appVersion: '0.1.0',
});

function contract(name: string, make: () => OutboxStore) {
  describe(name, () => {
    let store: OutboxStore;
    beforeEach(() => { store = make(); });

    it('returns the oldest events first, whatever the insert or id order', async () => {
      const [a, b, c] = [ev(1), ev(30), ev(10)]; // ids ascend, ages do not
      for (const e of [a, b, c]) await store.add(e);
      expect((await store.peek(10)).map((e) => e.eventId)).toEqual([b.eventId, c.eventId, a.eventId]);
      expect((await store.peek(2)).length).toBe(2);
    });
    it('removes, counts and clears', async () => {
      const [a, b] = [ev(2), ev(1)];
      await store.add(a); await store.add(b);
      await store.remove([a.eventId]);
      expect(await store.count()).toBe(1);
      await store.clear();
      expect(await store.count()).toBe(0);
    });
  });
}

contract('InMemoryOutboxStore', () => new InMemoryOutboxStore());
contract('IndexedDbOutboxStore', () => new IndexedDbOutboxStore(5000, `test-${++n}`));

describe('IndexedDbOutboxStore trimming', () => {
  it('drops the oldest events past the cap, not random ones', async () => {
    const store = new IndexedDbOutboxStore(3, `test-trim-${++n}`);
    const events = [ev(50), ev(10), ev(40), ev(20), ev(30)]; // oldest: 50, 40, 30
    for (const e of events) await store.add(e);
    expect(await store.count()).toBe(3);
    const kept = (await store.peek(10)).map((e) => e.eventId);
    expect(kept).toEqual([events[4].eventId, events[3].eventId, events[1].eventId]); // 30, 20 and 10 minutes ago
  });
});

describe('IndexedDbOutboxStore upgrade', () => {
  it('upgrades a v1 database in place, keeping events and adding the occurredAt index', async () => {
    const name = `test-upgrade-${++n}`;
    const old = [ev(5), ev(60), ev(20)];
    const db1 = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('outbox', { keyPath: 'eventId' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const t = db1.transaction('outbox', 'readwrite');
      old.forEach((e) => t.objectStore('outbox').put(e));
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
    db1.close();

    const store = new IndexedDbOutboxStore(5000, name);
    expect(await store.count()).toBe(3);
    expect((await store.peek(10)).map((e) => e.eventId)).toEqual([old[1].eventId, old[2].eventId, old[0].eventId]);
  });
});
