import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OfflineService } from '../../core/offline/offline.service';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { NotesJob, NotesResult } from './notes-job';
import { NOTES_OFFLINE, NOTES_TOO_LONG } from './notes-errors';
import { MAX_STAFF_BARS, NotesPanel } from './notes-panel';
import { NOTES_RUNNER } from './notes-runner';
import { STAFF } from './notes-staff';
import { STT_DECODE } from './stt-tool.service';

const NOTES = [{ start: 0.5, end: 1, midi: 60 }, { start: 1, end: 1.5, midi: 61 }, { start: 1.5, end: 2.5, midi: 72 }];

describe('NotesPanel', () => {
  const decode = vi.fn();
  const runner = { run: vi.fn<(job: NotesJob, o: RunOptions) => Promise<NotesResult>>(), dispose: vi.fn() };
  const stats = { record: vi.fn(async () => undefined) };
  const online = signal(true);
  const staff = { load: vi.fn(async () => undefined), render: vi.fn(), clear: vi.fn() };
  const makeStaff = vi.fn(async () => staff);
  const blobs: Blob[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    online.set(true);
    blobs.length = 0;
    URL.createObjectURL = vi.fn((b: Blob) => `blob:${blobs.push(b)}`);
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('Worker', class {});
    decode.mockResolvedValue(new Float32Array(16000 * 3));
    runner.run.mockResolvedValue({ notes: NOTES });
    TestBed.configureTestingModule({ providers: [
      { provide: STT_DECODE, useValue: decode }, { provide: NOTES_RUNNER, useValue: runner }, { provide: StatsService, useValue: stats },
      { provide: OfflineService, useValue: { online } }, { provide: STAFF, useValue: makeStaff },
    ] });
  });
  afterEach(() => vi.unstubAllGlobals());

  async function setup(inputs: Record<string, unknown> = {}) {
    const f = TestBed.createComponent(NotesPanel);
    f.componentRef.setInput('file', new File([new Uint8Array(1234)], 'Song for Mr.Smith.MP3'));
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    const el = f.nativeElement as HTMLElement;
    const busy: boolean[] = [];
    f.componentInstance.busyChange.subscribe((b) => busy.push(b));
    await f.whenStable();
    const button = (name: string) => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === name)!;
    const click = async (name: string) => { button(name).click(); await new Promise((r) => setTimeout(r, 5)); await f.whenStable(); };
    return { f, el, busy, button, click };
  }

  it('shows the notes: a summary, a picture, a table and three files', async () => {
    const p = await setup({ start: 60 });
    await p.click('Find notes');
    expect(p.el.querySelector('#np-result')!.textContent).toBe('Notes: 3, from C4 to C5');
    expect(p.el.querySelectorAll('rect.note')).toHaveLength(3);
    expect([...p.el.querySelectorAll('tbody tr')].map((r) => [...r.children].map((c) => c.textContent))).toEqual([['1:00.50', '0.50', 'C4'], ['1:01.00', '0.50', 'C#4'], ['1:01.50', '1.00', 'C5']]);
    expect([...p.el.querySelectorAll<HTMLAnchorElement>('a[download]')].map((a) => a.download)).toEqual(['Song for Mr.Smith.mid', 'Song for Mr.Smith.musicxml', 'Song for Mr.Smith.txt']);
  });

  it('sends only the kind of file and its size to statistics, once per kind of result', async () => {
    const p = await setup();
    await p.click('Find notes');
    for (const a of p.el.querySelectorAll<HTMLAnchorElement>('a[download]')) { a.addEventListener('click', (e) => e.preventDefault()); a.click(); a.click(); }
    const base = { tool: 'audio', converter: 'mp3-to-notes', inputExt: 'mp3', sizeBytes: 1234 };
    expect(stats.record.mock.calls).toEqual([[{ ...base, outputExt: 'txt' }], [{ ...base, outputExt: 'mid' }], [{ ...base, outputExt: 'musicxml' }]]);
    expect(blobs.some((b) => b.type.includes('Smith'))).toBe(false);
  });

  it('gives the worker no file name and only addresses on this site', async () => {
    const p = await setup();
    await p.click('Find notes');
    const [job, o] = runner.run.mock.calls[0];
    expect(Object.keys(job).sort()).toEqual(['cacheName', 'ortMjs', 'ortWasm', 'ortWasmBytes', 'samples']);
    expect([job.ortMjs, job.ortWasm].every((u) => /^\/ort\//.test(u))).toBe(true);
    expect(o.transfer).toEqual([job.samples.buffer]);
  });

  it('shows the download and the progress, and Cancel leaves no result and no event', async () => {
    let fail!: (e: Error) => void;
    runner.run.mockImplementation((_j, o) => new Promise((_r, reject) => {
      fail = reject;
      o.onEvent!({ type: 'stage', stage: 'loading' });
      o.onEvent!({ type: 'bytes', done: 5, total: 10 });
      o.signal!.addEventListener('abort', () => fail(new ToolAbortedError()));
    }));
    const p = await setup();
    await p.click('Find notes');
    expect(p.el.querySelector('#np-progress')!.textContent).toContain('Getting the engine');
    expect(p.el.querySelector('progress')!.value).toBe(50);
    runner.run.mock.calls[0][1].onEvent!({ type: 'stage', stage: 'running' });
    runner.run.mock.calls[0][1].onProgress!(0.25);
    await p.f.whenStable();
    expect(p.el.textContent).toContain('25%');
    expect(p.busy).toEqual([false, true]);
    await p.click('Cancel');
    expect(p.busy).toEqual([false, true, false]);
    expect(p.button('Find notes')).toBeTruthy();
    expect(p.el.querySelector('.err')).toBeNull();
    expect(stats.record).not.toHaveBeenCalled();
  });

  it('says so when there are no notes', async () => {
    runner.run.mockResolvedValue({ notes: [] });
    const p = await setup();
    await p.click('Find notes');
    expect(p.el.querySelector('#np-error')!.textContent).toContain('No clear notes found');
    expect(p.el.querySelector('a[download]')).toBeNull();
    expect(p.button('Try again')).toBeTruthy();
    expect(stats.record).not.toHaveBeenCalled();
  });

  it('names the size of the first download until everything is saved', async () => {
    const saved = { all: false };
    vi.stubGlobal('caches', { match: async () => (saved.all ? new Response('x') : undefined) });
    const p = await setup();
    await vi.waitFor(() => expect(p.el.textContent).toContain('The first time, the engine is downloaded from this site (about 14 MB)'));
    saved.all = true;
    await p.click('Find notes');
    await vi.waitFor(() => expect(p.el.textContent).not.toContain('The first time'));
  });

  it('blames being offline for a failed download only', async () => {
    online.set(false);
    const p = await setup();
    decode.mockRejectedValueOnce(new DOMException('x', 'EncodingError'));
    await p.click('Find notes');
    expect(p.el.querySelector('#np-error')!.textContent).toContain('could not be read');
    runner.run.mockRejectedValueOnce(new ToolError('x', 'oom'));
    await p.click('Try again');
    expect(p.el.querySelector('#np-error')!.textContent).toContain('ran out of memory');
  });

  it('refuses more than ten minutes before reading, and after reading when the length was not known', async () => {
    const p = await setup({ duration: 700 });
    await p.click('Find notes');
    expect(p.el.querySelector('#np-error')!.textContent).toBe(NOTES_TOO_LONG);
    expect(decode).not.toHaveBeenCalled();
    p.f.componentRef.setInput('end', 500);
    await p.f.whenStable();
    await p.click('Find notes');
    expect(p.el.querySelector('#np-result')).not.toBeNull();
    decode.mockResolvedValue({ length: 16000 * 700 } as Float32Array);
    p.f.componentRef.setInput('duration', null);
    p.f.componentRef.setInput('end', null);
    await p.f.whenStable();
    await p.click('Find notes');
    expect(p.el.querySelector('#np-error')!.textContent).toBe(NOTES_TOO_LONG);
  });

  it('explains failures and stops the engine after one', async () => {
    const cases: [unknown, string][] = [
      [new ToolError('x', 'not-installed'), 'not installed on this server'], [new ToolError('x', 'interrupted'), 'download was interrupted'],
      [new ToolError('x', 'worker_crash'), 'ran out of memory'], [new ToolError('secret', 'engine'), 'Finding notes did not work'], [new DOMException('x', 'EncodingError'), 'could not be read'],
    ];
    const p = await setup();
    for (const [error, text] of cases) {
      runner.run.mockRejectedValueOnce(error);
      await p.click(p.button('Find notes') ? 'Find notes' : 'Try again');
      expect(p.el.querySelector('#np-error')!.textContent).toContain(text);
    }
    expect(runner.dispose).toHaveBeenCalledTimes(cases.length);
    online.set(false);
    runner.run.mockRejectedValueOnce(new ToolError('x', 'interrupted'));
    await p.click('Try again');
    expect(p.el.querySelector('#np-error')!.textContent).toBe(NOTES_OFFLINE);
  });

  it('writes the files again for another tempo, and keeps the last good one', async () => {
    const p = await setup();
    await p.click('Find notes');
    const input = p.el.querySelector<HTMLInputElement>('#np-bpm')!;
    const type = async (v: string) => { input.value = v; input.dispatchEvent(new Event('input')); await p.f.whenStable(); };
    const xml = async () => blobs.filter((b) => b.type.includes('musicxml')).at(-1)!.text();
    await type('120');
    expect(await xml()).toContain('<per-minute>120</per-minute>');
    const done = async () => { input.dispatchEvent(new Event('change')); await p.f.whenStable(); };
    await type('5');
    expect(p.el.querySelector('.err')).toBeNull();
    await done();
    expect(p.el.textContent).toContain('Enter a tempo from 30 to 300.');
    expect(await xml()).toContain('<per-minute>120</per-minute>');
    await p.click('Half tempo');
    expect(input.value).toBe('60');
    expect(p.el.querySelector('.err')).toBeNull();
    await type('');
    await done();
    expect(input.value).toBe('60');
    expect(p.el.querySelector('.err')).toBeNull();
    document.body.append(p.el);
    p.button('Half tempo').focus();
    await p.click('Half tempo');
    expect(input.value).toBe('30');
    expect(p.el.querySelector('.tempo [role=status]')!.textContent).toBe('Tempo: 30 beats per minute');
    expect(p.button('Half tempo').getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(p.button('Half tempo'));
    await p.click('Half tempo');
    expect(input.value).toBe('30');
    await type('95');
    await p.click('Half tempo');
    expect(input.value).toBe('48');
    await p.click('Double tempo');
    expect(input.value).toBe('95');
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('loads the staff only when it is asked for, and shows the start of a long piece', async () => {
    runner.run.mockResolvedValue({ notes: Array.from({ length: 400 }, (_, i) => ({ start: i * 0.6, end: i * 0.6 + 0.5, midi: 60 })) });
    const p = await setup();
    await p.click('Find notes');
    expect(makeStaff).not.toHaveBeenCalled();
    expect(p.el.querySelectorAll('tbody tr')).toHaveLength(200);
    await p.click('Show sheet music');
    await vi.waitFor(() => expect(staff.render).toHaveBeenCalledTimes(1));
    expect(makeStaff).toHaveBeenCalledTimes(1);
    await p.f.whenStable();
    expect((staff.load.mock.calls as unknown as [string][])[0][0].match(/<measure /g)).toHaveLength(MAX_STAFF_BARS);
    expect(p.el.textContent).toContain(`The first ${MAX_STAFF_BARS} of`);
    await p.click('Hide sheet music');
    expect(p.el.querySelector('.staff')).toBeNull();
    staff.load.mockRejectedValueOnce(new Error('x'));
    await p.click('Show sheet music');
    await vi.waitFor(() => expect(p.el.textContent).toContain('could not be drawn'));
  });

  it('drops the result when the file or the part changes', async () => {
    const p = await setup();
    await p.click('Find notes');
    p.f.componentRef.setInput('start', 2);
    await p.f.whenStable();
    expect(p.el.querySelector('#np-result')).toBeNull();
  });

  it('cannot start while the times are wrong', async () => {
    const p = await setup({ blocked: true });
    expect(p.button('Find notes').disabled).toBe(true);
  });
});
