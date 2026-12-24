import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryOutboxStore } from './outbox-store';
import { OUTBOX_STORE, STATS_ENDPOINT, StatsService } from './stats.service';
import { sanitizeErrorMessage } from './sanitize';

const ALLOWED = [
  'eventId', 'installId', 'occurredAt', 'tool', 'converter', 'inputExt', 'outputExt', 'sizeBytes',
  'status', 'errorType', 'errorMessage', 'appVersion', 'timeZone', 'locale',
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

  it('records errors without leaking paths or file names', async () => {
    await service.record({ ...report, error: new Error('Cannot read "secret plans.csv" at /home/me/docs/secret plans.csv') });
    const [e] = await store.peek(1);
    expect(e.status).toBe('error');
    expect(e.errorMessage).not.toContain('secret');
    expect(e.errorMessage).not.toContain('/home');
  });
});

describe('sanitize', () => {
  it('strips paths, file names and quoted text', () => {
    const out = sanitizeErrorMessage('Failed on C:\\Users\\me\\a.pdf and "my text" in report.csv');
    expect(out).not.toMatch(/Users|a\.pdf|my text|report/);
  });
  it('strips single-segment paths, urls, e-mails and control characters', () => {
    const out = sanitizeErrorMessage('open /secret failed\u0000 at https://x.test/a?b=1 for me@example.com');
    expect(out).not.toMatch(/secret|https|x\.test|example|@|\u0000/);
  });
  it('keeps ordinary apostrophes and leaves no slash or backslash behind', () => {
    const out = sanitizeErrorMessage("can't read it and don't retry, use and/or");
    expect(out).toContain("can't read it and don't retry");
    expect(out).not.toMatch(/[\\/]/);
  });
  it('truncates', () => expect(sanitizeErrorMessage('x'.repeat(900)).length).toBe(500));
});
