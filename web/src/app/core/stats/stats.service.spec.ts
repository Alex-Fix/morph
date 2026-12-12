import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InMemoryOutboxStore } from './outbox-store';
import { OUTBOX_STORE, STATS_ENDPOINT, StatsService } from './stats.service';
import { sanitizeErrorMessage, extensionOf } from './sanitize';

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
  afterEach(() => vi.unstubAllGlobals());

  const report = { tool: 'json', converter: 'pretty', inputExt: 'json', outputExt: 'json', sizeBytes: 12 };

  it('sends only allowlisted fields', async () => {
    await service.record(report);
    await service.flush();
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    for (const key of Object.keys(body.events[0])) expect(ALLOWED).toContain(key);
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

  it('keeps events on 429 and 500, drops them on 400', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 429 });
    await service.record(report);
    await service.flush();
    expect(await store.count()).toBe(1);
    fetchMock.mockResolvedValue({ ok: false, status: 500 });
    await service.flush();
    expect(await store.count()).toBe(1);
    fetchMock.mockResolvedValue({ ok: false, status: 400 });
    await service.flush();
    expect(await store.count()).toBe(0);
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
  it('truncates', () => expect(sanitizeErrorMessage('x'.repeat(900)).length).toBe(500));
  it('keeps only the extension of a file name', () => {
    expect(extensionOf('My Secret Report.CSV')).toBe('csv');
    expect(extensionOf('noext')).toBe('none');
  });
});
