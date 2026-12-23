import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { PythonPage } from './python-page';
import { PythonJob, PythonResult } from './python-job';
import { RunResult } from './python-model';
import { PYTHON_RUNNER } from './python-runner';

describe('PythonPage', () => {
  let finish: (r: Partial<RunResult>) => void;
  let options: RunOptions;
  let fail: (e: unknown) => void;
  const runner = {
    run: (_: PythonJob, opts: RunOptions = {}) => new Promise<PythonResult>((resolve, reject) => {
      options = opts;
      fail = reject;
      finish = (r) => resolve({ op: 'done', result: { status: 'ok', ms: 700, truncated: false, skippedFiles: 0, files: [], ...r } } as PythonResult);
      opts.signal?.addEventListener('abort', () => reject(new ToolAbortedError()));
    }),
    dispose: () => undefined,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record: () => Promise.resolve() } }, { provide: PYTHON_RUNNER, useValue: runner }] });
  });

  async function page() {
    const f = TestBed.createComponent(PythonPage);
    document.body.appendChild(f.nativeElement);
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const button = (label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
    const settle = async () => { await new Promise((r) => setTimeout(r, 30)); await f.whenStable(); };
    return {
      el, button, settle,
      shortcut: () => (f.componentInstance as unknown as { run(): Promise<void> }).run(), // what the editor calls on Ctrl+Enter
      off: (label: string) => button(label).getAttribute('aria-disabled') === 'true',
      text: (sel: string) => el.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim(),
      run: async () => { button('Run').click(); await settle(); },
      end: async (r: Partial<RunResult> = {}) => { finish(r); await settle(); },
    };
  }

  it('marks the buttons that do nothing now', async () => {
    const p = await page();
    expect(['Run', 'Stop', 'Clear output', 'Copy output', 'Download .txt'].map(p.off)).toEqual([false, true, true, true, true]);
    await p.run();
    expect([p.off('Run'), p.off('Stop')]).toEqual([true, false]);
    options.onEvent?.({ type: 'output', stream: 'out', text: 'hi\n' });
    await p.end();
    expect(['Run', 'Stop', 'Clear output', 'Copy output'].map(p.off)).toEqual([false, true, false, false]);
  });

  it('says that it starts once everything is loaded', async () => {
    const p = await page();
    await p.run();
    options.onProgress?.(0.5);
    await p.settle();
    expect(p.text('p.status')).toBe('Loading Python… 50%');
    options.onProgress?.(1);
    await p.settle();
    expect(p.text('p.status')).toBe('Starting Python…');
    await p.end();
  });

  it('shows the outcome in the output header until the output is cleared', async () => {
    const p = await page();
    expect(p.el.querySelector('.badge')).toBeNull();
    await p.run();
    await p.end();
    expect(p.text('.badge')).toBe('✓ Done');
    await p.run();
    p.button('Stop').click();
    await p.settle();
    expect(p.text('.badge')).toBe('■ Stopped.');
    await p.run();
    await p.end({ status: 'error', error: 'ZeroDivisionError' });
    expect(p.text('.badge')).toBe('✗ Failed');
    p.button('Clear output').click();
    await p.settle();
    expect(p.el.querySelector('.badge')).toBeNull();
    expect(p.text('p.status')).toBe('Ready.');
  });

  it('says in the status that the output was cut, and ends it at a line break', async () => {
    const p = await page();
    await p.run();
    options.onEvent?.({ type: 'output', stream: 'out', text: 'one\ntw' });
    await p.end({ truncated: true });
    expect(p.text('p.status')).toBe('Finished in 0.7 s. The output was cut at 1,000,000 characters.');
    expect(p.el.querySelector('pre.out')?.textContent).toBe('one\n');
  });

  it('brings the output into view after Run and keeps the focus on Run, but does not scroll after the shortcut', async () => {
    const p = await page();
    const scrolled = vi.fn();
    const area = p.el.querySelector<HTMLElement>('[data-result-area]')!;
    area.scrollIntoView = scrolled;
    p.button('Run').focus();
    await p.run();
    await p.end();
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(p.button('Run'));
    void p.shortcut();
    await p.settle();
    await p.end();
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('brings the error into view, not the empty output, when the code could not be run', async () => {
    const p = await page();
    const proto = Element.prototype as { scrollIntoView?: unknown };
    const old = proto.scrollIntoView;
    const seen: Element[] = [];
    proto.scrollIntoView = function (this: Element) { seen.push(this); };
    try {
      await p.run();
      fail(new ToolError('Could not load Python.', 'load_failed'));
      await p.settle();
    } finally { proto.scrollIntoView = old; }
    expect(seen).toEqual([p.el.querySelector('[role=alert]')]);
  });
});
