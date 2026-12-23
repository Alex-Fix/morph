import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Handoff } from '../../core/handoff/handoff';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { CSharpJob } from './csharp-job';
import { CSharpPage } from './csharp-page';
import { CSHARP_RUNNER } from './csharp-runner';

const OK = { status: 'ok', truncated: false, files: [], skippedFiles: 0 };
type Opts = { signal: AbortSignal; onEvent: (data: unknown) => void };

describe('CSharpPage', () => {
  const record = vi.fn((_e: Record<string, unknown>) => Promise.resolve());
  const dispose = vi.fn();
  let compiled: (o: Opts) => unknown;
  let ran: (o: Opts) => unknown;
  const jobs: CSharpJob[] = [];
  const runner = {
    supported: true,
    noticeUrl: '/csharp/x/NOTICE.txt',
    run: vi.fn(async (job: CSharpJob, o: Opts) => {
      jobs.push(job);
      if (job.op === 'init') return { op: 'ready' };
      if (job.op === 'compile') return compiled(o);
      o.onEvent({ type: 'phase', phase: 'running' });
      return ran(o);
    }),
    dispose,
  };
  const untilAborted = (o: Opts) => new Promise((_r, reject) => o.signal.addEventListener('abort', () => reject(new ToolAbortedError())));

  beforeEach(() => {
    vi.clearAllMocks();
    jobs.length = 0;
    runner.supported = true;
    compiled = () => ({ op: 'compiled', program: { dll: new Uint8Array(1), pdb: new Uint8Array(1), script: true } });
    ran = () => ({ op: 'done', result: OK });
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record } }, { provide: CSHARP_RUNNER, useValue: runner }] });
  });

  async function runPage() {
    const fixture = TestBed.createComponent(CSharpPage);
    const settle = async () => { await new Promise((r) => setTimeout(r)); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const before = jobs.length;
    const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;
    button('Run').click();
    await settle();
    return { el, before, settle, button, status: () => el.querySelector('.status')!.textContent, out: () => el.querySelector('pre.out')! };
  }

  it('compiles, then runs, shows output as text and records only content-free fields', async () => {
    ran = (o) => { o.onEvent({ type: 'output', stream: 'out', text: '<img src=x onerror=alert(1)>\n' }); return { op: 'done', result: { ...OK, value: '42' } }; };
    const p = await runPage();
    expect(jobs.map((j) => j.op)).toEqual(['init', 'compile', 'run']);
    expect(p.status()).toMatch(/^Finished in /);
    expect(p.out().querySelector('img')).toBeNull();
    expect(p.out().textContent).toContain('<img src=x');
    expect(p.el.querySelector('.value')!.textContent).toBe('42');
    expect(p.el.querySelector('a[href="/csharp/x/NOTICE.txt"]')).not.toBeNull();
    expect(record).toHaveBeenCalledTimes(1);
    const sent = record.mock.calls[0][0];
    expect(Object.keys(sent).sort()).toEqual(['converter', 'inputExt', 'sizeBytes', 'tool']);
    expect(sent).toMatchObject({ tool: 'csharp', converter: 'csharp', inputExt: 'cs' });
    // A second run does not load the engine again.
    p.button('Run').click();
    await p.settle();
    expect(jobs.map((j) => j.op).slice(3)).toEqual(['compile', 'run']);
  });

  it('shows compiler errors and runs nothing', async () => {
    compiled = () => ({ op: 'errors', text: 'line 1, col 2: error CS1002: ; expected' });
    const p = await runPage();
    expect(p.status()).toBe('The code did not compile.');
    expect(p.out().querySelector('.errtext')!.textContent).toContain('CS1002');
    expect(jobs.map((j) => j.op)).toEqual(['init', 'compile']);
    expect(record.mock.calls[0][0]['error']).toMatchObject({ kind: 'compile_error', message: 'compile_error' });
  });

  it('names an exit code, an exception and used-up memory', async () => {
    ran = () => ({ op: 'done', result: { ...OK, exitCode: 3 } });
    expect((await runPage()).status()).toMatch(/^Finished with exit code 3 in /);
    ran = () => ({ op: 'done', result: { ...OK, status: 'error', error: 'System.Exception: secret' } });
    let p = await runPage();
    expect(p.status()).toMatch(/^Finished with an error in /);
    expect(p.out().textContent).toContain('System.Exception: secret');
    expect(record.mock.lastCall![0]['error']).toMatchObject({ kind: 'csharp_error', message: 'csharp_error' });
    ran = () => ({ op: 'done', result: { ...OK, status: 'memory' } });
    p = await runPage();
    expect(p.status()).toBe('The code used more memory than the sandbox allows (512 MB).');
    expect(p.el.textContent!.split('more memory than the sandbox')).toHaveLength(2);
    expect(record.mock.lastCall![0]['error']).toMatchObject({ kind: 'memory_limit' });
  });

  it('repeats the outcome next to the output, and says in the status line that output was cut', async () => {
    const mark = (p: { el: HTMLElement }) => p.el.querySelector('.badge')?.textContent!.trim();
    ran = (o) => { o.onEvent({ type: 'output', stream: 'out', text: 'whole line\nhalf a li' }); return { op: 'done', result: { ...OK, truncated: true } }; };
    let p = await runPage();
    expect(mark(p)).toBe('✓ Done');
    expect(p.out().textContent).toBe('whole line\n');
    expect(p.status()).toMatch(/^Finished in .+ s\. .+/);
    p.button('Clear output').click();
    await p.settle();
    expect(mark(p)).toBeUndefined();
    expect(p.status()).toBe('Ready.');
    compiled = () => ({ op: 'errors', text: 'line 1, col 2: error CS1002: ; expected' });
    p = await runPage();
    expect(mark(p)).toBe('✗ Failed');
  });

  it('counts the seconds while code runs', async () => {
    ran = untilAborted;
    const p = await runPage();
    expect(p.el.querySelector('.run-row .hint')).toBeNull();
    await new Promise((r) => setTimeout(r, 1100));
    await p.settle();
    expect(p.el.querySelector('.run-row .hint')!.textContent).toBe('1 s');
    p.button('Stop').click();
    await p.settle();
    expect(p.el.querySelector('.run-row .hint')).toBeNull();
  });

  it('says once that the engine did not load, and what to do', async () => {
    runner.run.mockRejectedValueOnce(new ToolError('x', 'load_failed'));
    const p = await runPage();
    expect(p.status()).toBe('The C# engine could not be loaded. Check your connection, then press Run again.');
    expect(p.el.textContent!.split('could not be loaded')).toHaveLength(2);
  });

  it('marks a result as old once the code or the input changes, until it runs again', async () => {
    const old = (p: { el: HTMLElement }) => p.el.textContent!.includes('From before your last change');
    const p = await runPage();
    expect(old(p)).toBe(false);
    const stdin = p.el.querySelector<HTMLTextAreaElement>('textarea.small')!;
    stdin.value = 'Ada';
    stdin.dispatchEvent(new Event('input'));
    await p.settle();
    expect(old(p)).toBe(true);
    p.button('Run').click();
    await p.settle();
    expect(old(p)).toBe(false);
  });

  it('keeps the focus when files are removed, and explains a refused file next to Add files', async () => {
    const p = await runPage();
    document.body.append(p.el);
    const input = p.el.querySelector<HTMLInputElement>('input[type=file]')!;
    const pick = async (files: File[]) => {
      Object.defineProperty(input, 'files', { value: files, configurable: true });
      input.dispatchEvent(new Event('change'));
      await p.settle();
    };
    await pick([new File(['x'], 'a.txt'), new File(['y'], 'b.txt')]);
    const remove = () => [...p.el.querySelectorAll<HTMLButtonElement>('ul.list button')];
    remove()[1].click();
    await p.settle();
    expect(document.activeElement).toBe(remove()[0]);
    remove()[0].click();
    await p.settle();
    expect(remove()).toEqual([]);
    expect(document.activeElement).toBe(input);
    await pick(Array.from({ length: 200 }, (_, i) => new File(['x'], `${i}.txt`)));
    expect(p.el.querySelector('.more-body [role=status]')!.textContent).toMatch(/^At most \d+ files/);
    p.el.remove();
  });

  it('stops a run without counting it, and keeps the compiler for the next one', async () => {
    ran = untilAborted;
    const p = await runPage();
    p.button('Stop').click();
    await p.settle();
    expect(p.status()).toBe('Stopped.');
    expect(record).not.toHaveBeenCalled();
    ran = () => ({ op: 'done', result: OK });
    p.button('Run').click();
    await p.settle();
    expect(jobs.map((j) => j.op)).toEqual(['init', 'compile', 'run', 'compile', 'run']);
  });

  it('loads again after compiling was stopped, because that ended the compiler', async () => {
    compiled = untilAborted;
    const p = await runPage();
    p.button('Stop').click();
    await p.settle();
    p.button('Run').click();
    await p.settle();
    expect(jobs.map((j) => j.op)).toEqual(['init', 'compile', 'init', 'compile']);
  });

  it('ends code at the time limit and counts it as such', async () => {
    ran = untilAborted;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    try {
      const p = await runPage();
      await vi.advanceTimersByTimeAsync(61_000);
      await p.settle();
      expect(record.mock.calls[0][0]['error']).toMatchObject({ kind: 'timeout' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows its own text for a failure and ends the workers', async () => {
    compiled = () => { throw new ToolError('secret text from the worker', 'engine_crash'); };
    const p = await runPage();
    expect(p.status()).toBe('The C# engine stopped. The next run starts a fresh one.');
    expect(p.el.textContent).not.toContain('secret text');
    expect(dispose).toHaveBeenCalled();
  });

  it('says so before anything is loaded when the browser cannot run .NET', async () => {
    runner.supported = false;
    const p = await runPage();
    expect(p.el.querySelector('[role=alert]')!.textContent).toContain('This browser cannot run the C# sandbox');
    expect(p.el.textContent).not.toContain('The first run downloads');
    expect(p.status()).toBe('');
    expect(jobs).toEqual([]);
  });

  it('shows a handed-over file and never runs it by itself', async () => {
    vi.spyOn(TestBed.inject(Handoff), 'take').mockReturnValue({ text: 'Console.WriteLine(7);' });
    const p = await runPage();
    expect(p.before).toBe(0);
    expect(jobs.find((j) => j.op === 'compile')).toMatchObject({ source: 'Console.WriteLine(7);' });
  });
});
