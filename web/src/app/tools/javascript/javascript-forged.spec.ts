import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Handoff } from '../../core/handoff/handoff';
import { StatsService } from '../../core/stats/stats.service';
import { WorkerToolRunner } from '../../core/tool-runner/worker-tool-runner';
import { JavascriptPage } from './javascript-page';
import { JAVASCRIPT_RUNNER } from './javascript-runner';
import { JsJob, JsResult } from './js-job';
import { ERR, LIMITS } from './js-model';

// The page with the real WorkerToolRunner and a fake Worker, so a test can post anything a worker could.

const OK = { status: 'ok', module: false, unfinished: false, importFailed: false, memory: false, truncated: false, files: [], skippedFiles: 0, ms: 120, restart: false };
const STATS_KINDS = ['js_error', 'timeout', 'memory_limit', 'engine_crash', 'worker_crash', 'load_failed'];

class FakeWorker extends EventTarget {
  static all: FakeWorker[] = [];
  readonly posted: { id: number; input: JsJob }[] = [];
  terminated = false;
  constructor() { super(); FakeWorker.all.push(this); }
  postMessage(msg: { id: number; input: JsJob }) {
    this.posted.push(msg);
    if (msg.input.op === 'init') queueMicrotask(() => this.send({ id: msg.id, type: 'result', output: { op: 'ready' } }));
  }
  terminate() { this.terminated = true; }
  send(data: unknown) { this.dispatchEvent(new MessageEvent('message', { data })); }
  get runId() { return this.posted.find((m) => m.input.op === 'run')!.id; }
}

describe('JavascriptPage against forged worker messages and repeated actions', () => {
  const record = vi.fn((_e: Record<string, unknown>) => Promise.resolve());

  beforeEach(() => {
    vi.clearAllMocks();
    FakeWorker.all = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: StatsService, useValue: { record } },
        { provide: JAVASCRIPT_RUNNER, useFactory: () => new WorkerToolRunner<JsJob, JsResult>(() => new FakeWorker() as unknown as Worker) },
      ],
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  async function open() {
    const fixture = TestBed.createComponent(JavascriptPage);
    const settle = async () => {
      if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(20);
      else await new Promise((r) => setTimeout(r, 30));
      fixture.detectChanges();
    };
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const run = () => el.querySelector<HTMLButtonElement>('button.primary')!;
    return {
      fixture, el, settle, run,
      stop: () => run().nextElementSibling as HTMLButtonElement,
      status: () => el.querySelector('.status')!.textContent!,
      out: () => el.querySelector('pre.out')!.textContent!,
      worker: () => FakeWorker.all.at(-1)!,
      start: async () => { run().click(); await settle(); return FakeWorker.all.at(-1)!; },
    };
  }

  it('ignores messages with another id and malformed events', async () => {
    const p = await open();
    const w = await p.start();
    const id = w.runId;
    w.send({ id: id + 1, type: 'result', output: { op: 'done', result: { ...OK, value: 'FORGED' } } });
    w.send({ id: id - 1, type: 'event', data: { type: 'output', stream: 'out', text: 'OLD RUN' } });
    for (const data of [null, 'x', { type: 'output', stream: 'html', text: 'BAD' }, { type: 'output', stream: 'out', text: { toString: () => 'BAD' } }, { type: 'eval', text: 'BAD' }, { type: 'phase', phase: 'idle' }]) {
      w.send({ id, type: 'event', data });
    }
    await p.settle();
    expect(p.status()).toBe('Running…');
    expect(p.out()).toBe('');
    w.send({ id, type: 'result', output: { op: 'done', result: OK } });
    await p.settle();
    expect(p.status()).toBe('Finished in 0.1 s.');
    expect(p.el.textContent).not.toContain('FORGED');
    // Late events of a finished run are not shown.
    w.send({ id, type: 'event', data: { type: 'output', stream: 'out', text: 'LATE' } });
    await p.settle();
    expect(p.out()).toBe('');
  });

  it('shows forged strings as text, cuts them, and keeps forged files harmless', async () => {
    const p = await open();
    const w = await p.start();
    const html = '<img src=x onerror=alert(1)>';
    w.send({ id: w.runId, type: 'event', data: { type: 'output', stream: 'err', text: html } });
    w.send({
      id: w.runId, type: 'result',
      output: { op: 'done', result: { ...OK, status: 'error', error: html + 'e'.repeat(LIMITS.maxErrorChars * 2), value: html, ms: Infinity, extra: 'SECRET', files: [{ name: '../../<b>.html', data: new ArrayBuffer(3), url: 'https://evil.example/' }] } },
    });
    await p.settle();
    expect(p.el.querySelector('img, b')).toBeNull();
    expect(p.el.querySelector('.value')!.textContent).toBe(html);
    expect(p.out().length).toBeLessThan(LIMITS.maxErrorChars + 200);
    expect(p.el.textContent).not.toContain('SECRET');
    const link = p.el.querySelector<HTMLAnchorElement>('a[download]')!;
    expect(link.getAttribute('download')).toBe('_b_.html');
    expect(link.getAttribute('href')).toMatch(/^blob:/);
    expect(p.status()).toBe('Finished with an error in 0.00 s.');
  });

  it.each([
    ['a status that does not exist', { type: 'result', output: { op: 'done', result: { ...OK, status: 'owned' } } }],
    ['a second ready instead of a result', { type: 'result', output: { op: 'ready' } }],
    ['no output', { type: 'result' }],
    ['an unknown failure kind', { type: 'error', kind: 'SECRET kind', message: 'SECRET message', detail: 'SECRET detail' }],
    ['a known failure kind with its own message', { type: 'error', kind: 'engine_crash', message: 'SECRET message' }],
    ['an unknown message type', { type: 'whatever', message: 'SECRET' }],
  ])('treats %s as a broken engine: own text, fixed statistics, fresh worker', async (_name, msg) => {
    const p = await open();
    const w = await p.start();
    w.send({ id: w.runId, ...msg });
    await p.settle();
    expect(p.el.textContent).not.toContain('SECRET');
    expect([ERR.unexpected, ERR.engine_crash]).toContain(p.status());
    expect(w.terminated).toBe(true);
    const sent = record.mock.calls[0][0] as { error: Error & { kind: string } };
    expect(STATS_KINDS).toContain(sent.error.kind);
    expect(sent.error.message).toBe(sent.error.kind);
    expect(JSON.stringify(record.mock.calls)).not.toContain('SECRET');
    await p.start();
    expect(FakeWorker.all).toHaveLength(2);
    expect(p.worker().posted[0].input).toEqual({ op: 'init' });
  });

  it('reports a worker that dies as worker_crash', async () => {
    const p = await open();
    const w = await p.start();
    w.dispatchEvent(new ErrorEvent('error'));
    await p.settle();
    expect(p.status()).toBe(ERR.worker_crash);
    expect(w.terminated).toBe(true);
    expect((record.mock.calls[0][0]['error'] as { kind: string }).kind).toBe('worker_crash');
  });

  it('starts one run for repeated clicks and Ctrl+Enter', async () => {
    const p = await open();
    p.run().click();
    p.run().click();
    await p.settle();
    p.run().click();
    p.el.querySelector('textarea.small')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
    await p.settle();
    expect(FakeWorker.all).toHaveLength(1);
    expect(p.worker().posted.map((m) => m.input.op)).toEqual(['init', 'run']);
  });

  it('Stop ends the worker, records nothing, ignores a later answer, and the next run works', async () => {
    const p = await open();
    const w = await p.start();
    const id = w.runId;
    w.send({ id, type: 'event', data: { type: 'output', stream: 'out', text: 'partial' } });
    p.stop().click();
    p.stop().click();
    await p.settle();
    w.send({ id, type: 'result', output: { op: 'done', result: { ...OK, value: 'FORGED' } } });
    await p.settle();
    expect(w.terminated).toBe(true);
    expect(p.status()).toBe('Stopped.');
    expect(p.out()).toBe('partial');
    expect(p.el.textContent).not.toContain('FORGED');
    expect(record).not.toHaveBeenCalled();
    const next = await p.start();
    expect(next).not.toBe(w);
    next.send({ id: next.runId, type: 'result', output: { op: 'done', result: OK } });
    await p.settle();
    expect(p.status()).toBe('Finished in 0.1 s.');
  });

  it('ends a worker that does not answer 3 s after the time limit, and counts it as a timeout', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const p = await open();
    const w = await p.start();
    await vi.advanceTimersByTimeAsync(30_000 + LIMITS.hardStopGraceMs - 200);
    expect(w.terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(400);
    await p.settle();
    expect(w.terminated).toBe(true);
    expect(p.status()).toBe('Stopped: the time limit of 30 s was reached.');
    expect((record.mock.calls[0][0]['error'] as { kind: string }).kind).toBe('timeout');
  });

  it('ends the worker when the page is left during a run', async () => {
    const p = await open();
    const w = await p.start();
    p.fixture.destroy();
    await new Promise((r) => setTimeout(r, 10));
    expect(w.terminated).toBe(true);
    expect(record).not.toHaveBeenCalled();
  });

  it('writes nothing to storage and sends only allowed statistics fields, never content', async () => {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const p = await open();
    for (const [result, error] of [[OK, undefined], [{ ...OK, status: 'error', error: 'SECRET' }, 'js_error'], [{ ...OK, status: 'error', memory: true, error: 'SECRET' }, 'memory_limit'], [{ ...OK, status: 'timeout' }, 'timeout']] as const) {
      record.mockClear();
      const w = await p.start();
      const id = w.posted.at(-1)!.id;
      w.send({ id, type: 'event', data: { type: 'output', stream: 'out', text: 'SECRET' } });
      w.send({ id, type: 'result', output: { op: 'done', result: { ...result, value: 'SECRET', files: [{ name: 'SECRET.txt', data: new ArrayBuffer(1) }] } } });
      await p.settle();
      expect(record).toHaveBeenCalledTimes(1);
      const sent = record.mock.calls[0][0];
      expect(Object.keys(sent).sort()).toEqual(['converter', ...(error ? ['error'] : []), 'inputExt', 'sizeBytes', 'tool']);
      expect((sent['error'] as { kind?: string } | undefined)?.kind).toBe(error);
      expect(JSON.stringify(sent)).not.toMatch(/SECRET|console/);
    }
    expect(set).not.toHaveBeenCalled();
  });

  it('refuses a handed-over file that is too large and keeps the editor as it was', async () => {
    vi.spyOn(TestBed.inject(Handoff), 'take').mockReturnValue({ text: 'x'.repeat(LIMITS.maxSourceBytes + 1) });
    const p = await open();
    expect(p.el.querySelector('[role="alert"]')!.textContent).toContain('longer than 200 KB');
    const w = await p.start();
    expect((w.posted.at(-1)!.input as { source: string }).source.length).toBeLessThan(2000);
  });
});
