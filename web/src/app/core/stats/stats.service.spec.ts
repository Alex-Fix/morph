import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryOutboxStore } from './outbox-store';
import { ToolError } from '../tool-runner/tool-runner';
import { StatsEvent } from './stats-event';
import { OUTBOX_STORE, STATS_ENDPOINT, StatsService } from './stats.service';

const ALLOWED = [
  'eventId', 'installId', 'occurredAt', 'tool', 'converter', 'inputExt', 'outputExt', 'sizeBytes',
  'status', 'errorType', 'appVersion', 'timeZone', 'locale',
];

describe('StatsService', () => {
  let store: InMemoryOutboxStore;
  let service: StatsService;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    store = new InMemoryOutboxStore();
    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 });
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({
      providers: [
        { provide: OUTBOX_STORE, useValue: store },
        { provide: STATS_ENDPOINT, useValue: '/api/stats' },
      ],
    });
    service = TestBed.inject(StatsService);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  const report = { tool: 'json', converter: 'pretty', inputExt: 'json', outputExt: 'json', sizeBytes: 12 };

  it('sends only allowlisted fields', async () => {
    await service.record(report);
    await service.flush();
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    for (const key of Object.keys(body.events[0])) expect(ALLOWED).toContain(key);
  });

  it('never queues or sends part of a file name, whatever a tool reports', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await service.record({ ...report, tool: 'video', converter: 'smith-to-mp4', inputExt: 'smith' });
    const [e] = await store.peek(1);
    expect([e.converter, e.inputExt]).toEqual(['unknown-to-mp4', 'other']);
  });

  it('cleans events that an older version left in the queue before they are sent', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await service.record(report);
    await new Promise((r) => setTimeout(r)); // let the flush started by record() finish
    const [e] = await store.peek(1);
    await store.add({ ...e, tool: 'audio', converter: 'smith-to-mp3', inputExt: 'smith' });
    fetchMock.mockClear();
    fetchMock.mockResolvedValue({ ok: true, status: 202 });
    await service.flush();
    expect(fetchMock.mock.calls[0][1].body).not.toContain('smith');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).events[0]).toMatchObject({ converter: 'unknown-to-mp3', inputExt: 'other' });
    expect(await store.count()).toBe(0);
  });

  it('keeps events queued while the server is unreachable, then sends them once', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await service.record(report);
    await service.flush();
    expect(await store.count()).toBe(1);

    fetchMock.mockResolvedValue({ ok: true, status: 202 });
    await service.flush();
    expect(await store.count()).toBe(0);
    await service.flush();
    expect(fetchMock.mock.calls.filter(([, o]) => JSON.parse(o.body).events.length).length).toBe(2);
  });

  it('keeps events on 429, 500 and 404, drops them on 400', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429 });
    await service.record(report);
    await service.flush();
    expect(await store.count()).toBe(1);
    fetchMock.mockResolvedValue({ ok: false, status: 500 });
    await service.flush();
    expect(await store.count()).toBe(1);
    fetchMock.mockResolvedValue({ ok: false, status: 404 });
    await service.flush();
    expect(await store.count()).toBe(1);
    fetchMock.mockResolvedValue({ ok: false, status: 400 });
    await service.flush();
    expect(await store.count()).toBe(0);
  });

  it('on 400 for a batch, drops only the rejected events', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await service.record({ ...report, sizeBytes: 1 });
    await service.record({ ...report, sizeBytes: 2 });
    await service.record({ ...report, sizeBytes: 3 });
    await new Promise((r) => setTimeout(r)); // let the flushes started by record() finish
    fetchMock.mockClear();
    fetchMock.mockImplementation(async (_url: string, o: { body: string }) => {
      const { events } = JSON.parse(o.body);
      const bad = events.length > 1 || events[0].sizeBytes === 2;
      return { ok: !bad, status: bad ? 400 : 202 };
    });
    await service.flush();
    expect(await store.count()).toBe(0);
    const singles = fetchMock.mock.calls.map(([, o]) => JSON.parse(o.body).events).filter((e: unknown[]) => e.length === 1);
    expect(singles.map((e: { sizeBytes: number }[]) => e[0].sizeBytes)).toEqual([1, 2, 3]);
  });

  it('keeps the rest of a batch when a transient failure hits during one-by-one retry', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await service.record({ ...report, sizeBytes: 1 });
    await service.record({ ...report, sizeBytes: 2 });
    await new Promise((r) => setTimeout(r)); // let the flushes started by record() finish
    fetchMock.mockImplementation(async (_url: string, o: { body: string }) => {
      const { events } = JSON.parse(o.body);
      if (events.length > 1) return { ok: false, status: 400 };
      return events[0].sizeBytes === 1 ? { ok: true, status: 202 } : { ok: false, status: 503 };
    });
    await service.flush();
    expect(await store.count()).toBe(1);
  });

  it('is on by default and records nothing once switched off', async () => {
    expect(service.enabled()).toBe(true);
    await service.setEnabled(false);
    await service.record(report);
    await service.flush();
    expect(await store.count()).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('switching off clears the queue and the install id, and the choice is remembered', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await service.record(report);
    await new Promise((r) => setTimeout(r));
    expect(await store.count()).toBe(1);
    expect(localStorage.getItem('morph.installId')).not.toBeNull();

    await service.setEnabled(false);
    expect(await store.count()).toBe(0);
    expect(localStorage.getItem('morph.installId')).toBeNull();
    expect(localStorage.getItem('morph.statsEnabled')).toBe('off');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: OUTBOX_STORE, useValue: store }] });
    expect(TestBed.inject(StatsService).enabled()).toBe(false);
  });

  it('sends again after switching back on', async () => {
    await service.setEnabled(false);
    await service.setEnabled(true);
    await service.record(report);
    await new Promise((r) => setTimeout(r));
    expect(fetchMock).toHaveBeenCalled();
  });

  it('records only the kind of an error, never its message', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await service.record({ ...report, error: new ToolError('Unexpected token in "Mr.Kowalski"', 'invalid_json') });
    await service.record({ ...report, error: new ToolError('Cannot open Anna Kowalski notes.csv', 'unexpected') });
    await service.record({ ...report, error: Object.assign(new Error('Kowalski'), { name: 'Kowalski' }) });
    await service.record({ ...report, error: 'Kowalski' });
    const events = await store.peek(10);
    expect(events.map((e) => [e.status, e.errorType])).toEqual([['error', 'invalid_json'], ['error', 'unexpected'], ['error', 'unexpected'], ['error', 'unexpected']]);
    expect(JSON.stringify(events)).not.toMatch(/Kowalski|errorMessage/);
  });

  it('removes the error message that an older version left in the queue', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await service.record({ ...report, error: new Error('x') });
    await new Promise((r) => setTimeout(r)); // let the flush started by record() finish
    const [e] = await store.peek(1);
    await store.remove([e.eventId]);
    await store.add({ ...e, errorType: 'Kowalski', errorMessage: 'Cannot open Mr.Kowalski' } as StatsEvent);
    fetchMock.mockClear();
    fetchMock.mockResolvedValue({ ok: true, status: 202 });
    await service.flush();
    const { body } = fetchMock.mock.calls[0][1];
    expect(body).not.toMatch(/Kowalski|errorMessage/);
    expect(JSON.parse(body).events[0]).toMatchObject({ status: 'error', errorType: 'unexpected' });
    expect(await store.count()).toBe(0);
  });
});
