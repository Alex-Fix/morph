import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Handoff } from '../../core/handoff/handoff';
import { StatsService } from '../../core/stats/stats.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { JavascriptPage } from './javascript-page';
import { JAVASCRIPT_RUNNER } from './javascript-runner';
import { JsJob } from './js-job';

const OK = { status: 'ok', module: false, unfinished: false, importFailed: false, memory: false, truncated: false, files: [], skippedFiles: 0, ms: 120, restart: false };

describe('JavascriptPage', () => {
  const record = vi.fn((_e: Record<string, unknown>) => Promise.resolve());
  const dispose = vi.fn();
  /** What the fake worker answers to a run. */
  let answer: (emit: (data: unknown) => void) => unknown;
  const jobs: JsJob[] = [];
  const runner = {
    run: vi.fn(async (job: JsJob, opts: { onEvent: (data: unknown) => void }) => {
      jobs.push(job);
      return job.op === 'init' ? { op: 'ready' } : answer(opts.onEvent);
    }),
    dispose,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    jobs.length = 0;
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record } }, { provide: JAVASCRIPT_RUNNER, useValue: runner }] });
  });

  async function runPage() {
    const fixture = TestBed.createComponent(JavascriptPage);
    const settle = async () => { await new Promise((r) => setTimeout(r)); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const before = jobs.length;
    el.querySelector<HTMLButtonElement>('button.primary')!.click();
    await settle();
    return { el, before, settle, status: () => el.querySelector('.status')!.textContent, out: () => el.querySelector('pre.out')! };
  }

  it('shows output as text and records only content-free fields', async () => {
    answer = (emit) => { emit({ type: 'output', stream: 'out', text: '<img src=x onerror=alert(1)>\n' }); return { op: 'done', result: { ...OK, value: '42' } }; };
    const p = await runPage();
    expect(p.status()).toBe('Finished in 0.1 s.');
    expect(p.out().querySelector('img')).toBeNull();
    expect(p.out().textContent).toContain('<img src=x');
    expect(p.el.querySelector('.value')!.textContent).toBe('42');
    expect(record).toHaveBeenCalledTimes(1);
    const sent = record.mock.calls[0][0];
    expect(Object.keys(sent).sort()).toEqual(['converter', 'inputExt', 'sizeBytes', 'tool']);
    expect(sent).toMatchObject({ tool: 'javascript', converter: 'javascript', inputExt: 'js' });
  });

  it('ends with an error when only promises were rejected, without an empty error', async () => {
    answer = (emit) => { emit({ type: 'output', stream: 'err', text: 'Uncaught (in promise) Error: x\n' }); return { op: 'done', result: { ...OK, status: 'error' } }; };
    const p = await runPage();
    expect(p.status()).toBe('Finished with an error in 0.1 s.');
    expect(p.out().querySelectorAll('.errtext')).toHaveLength(1);
    expect(record.mock.calls[0][0]['error']).toMatchObject({ kind: 'js_error', message: 'js_error' });
  });

  it('copies the output, the error and the value of the last line', async () => {
    const writeText = vi.fn((_t: string) => Promise.resolve());
    const before = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    try {
      const copy = async () => {
        const p = await runPage();
        const button = [...p.el.querySelectorAll('button')].find((b) => b.textContent!.includes('Copy output'))!;
        button.click();
        await p.settle();
        expect(p.el.querySelector('.sr-only[role=status]')!.textContent).toBe('Copied');
        return writeText.mock.lastCall![0];
      };
      answer = () => ({ op: 'done', result: { ...OK, value: '2' } });
      expect(await copy()).toBe('2\n');
      answer = (emit) => { emit({ type: 'output', stream: 'out', text: 'no newline' }); return { op: 'done', result: { ...OK, value: '2' } }; };
      expect(await copy()).toBe('no newline\n2\n');
      answer = (emit) => { emit({ type: 'output', stream: 'out', text: 'a\n' }); return { op: 'done', result: { ...OK, status: 'error', error: 'Error: x' } }; };
      expect(await copy()).toBe('a\nError: x\n');
    } finally {
      if (before) Object.defineProperty(navigator, 'clipboard', before);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('takes no files while code runs', async () => {
    let end!: () => void;
    answer = () => new Promise((r) => (end = () => r({ op: 'done', result: OK })));
    const p = await runPage();
    const input = p.el.querySelector<HTMLInputElement>('input[type=file]')!;
    expect(input.disabled).toBe(true);
    end();
    await p.settle();
    expect(input.disabled).toBe(false);
  });

  it('moves the focus to Add files when the last file is removed', async () => {
    answer = () => ({ op: 'done', result: OK });
    const p = await runPage();
    document.body.append(p.el);
    const input = p.el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.txt')], configurable: true });
    input.dispatchEvent(new Event('change'));
    await p.settle();
    p.el.querySelector<HTMLButtonElement>('ul.list button')!.click();
    await p.settle();
    expect(p.el.querySelector('ul.list button')).toBeNull();
    expect(document.activeElement).toBe(input);
    p.el.remove();
  });

  it('names an added file that cannot be read, and does not count or restart the engine', async () => {
    answer = () => ({ op: 'done', result: OK });
    const p = await runPage();
    vi.clearAllMocks();
    const bad = new File(['x'], 'gone.txt');
    bad.arrayBuffer = () => Promise.reject(new DOMException('gone', 'NotReadableError'));
    const input = p.el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [bad], configurable: true });
    input.dispatchEvent(new Event('change'));
    await p.settle();
    p.el.querySelector<HTMLButtonElement>('button.primary')!.click();
    await p.settle();
    expect(p.status()).toBe('gone.txt: This file could not be read.');
    expect(record).not.toHaveBeenCalled();
    expect(dispose).not.toHaveBeenCalled();
  });

  it('says when the output was cut because it changed streams too often', async () => {
    answer = (emit) => { for (let i = 0; i < 5_001; i++) emit({ type: 'output', stream: i % 2 ? 'err' : 'out', text: 'x' }); return { op: 'done', result: OK }; };
    const p = await runPage();
    expect(p.el.textContent).toContain('it switched between normal and error output too many times');
  });

  it('shows only the import hint after an import error', async () => {
    answer = () => ({ op: 'done', result: { ...OK, status: 'error', error: 'ReferenceError: x', module: true, importFailed: true } });
    const p = await runPage();
    expect(p.el.textContent).toContain('Imports are not available in this sandbox');
    expect(p.el.textContent).not.toContain('so it ran as a module');
  });

  it('says when a top-level await was still waiting', async () => {
    answer = () => ({ op: 'done', result: { ...OK, module: true, unfinished: true } });
    const p = await runPage();
    expect(p.el.textContent).toContain('The code ended while a top-level await was still waiting');
  });

  it('shows its own text for a failure and for a forged answer, and starts a fresh worker', async () => {
    answer = () => { throw new ToolError('secret text from the worker', 'engine_crash'); };
    let p = await runPage();
    expect(p.status()).toBe('The JavaScript engine stopped. The next run starts a fresh one.');
    expect(p.el.textContent).not.toContain('secret text');
    expect(dispose).toHaveBeenCalled();
    answer = () => ({ op: 'done', result: { status: '<b>hi</b>' } });
    p = await runPage();
    expect(p.status()).toBe('The code could not be run.');
  });

  it('shows a handed-over file and never runs it by itself', async () => {
    vi.spyOn(TestBed.inject(Handoff), 'take').mockReturnValue({ text: 'console.log("from a file")' });
    answer = () => ({ op: 'done', result: OK });
    const p = await runPage();
    expect(p.before).toBe(0);
    expect(jobs.find((j) => j.op === 'run')).toMatchObject({ source: 'console.log("from a file")' });
  });

  it('brings the error into view when the code could not be run, else the output', async () => {
    const proto = Element.prototype as { scrollIntoView?: unknown };
    const old = proto.scrollIntoView;
    const seen: (string | null)[] = [];
    proto.scrollIntoView = function (this: Element) { seen.push(this.getAttribute('role') ?? this.tagName); };
    try {
      answer = () => { throw new ToolError('', 'worker_crash'); };
      const p = await runPage();
      expect(p.el.querySelector('[role=alert]')).not.toBeNull();
      answer = () => ({ op: 'done', result: OK });
      await runPage();
    } finally { proto.scrollIntoView = old; }
    expect(seen).toEqual(['alert', 'SECTION']);
  });
});
