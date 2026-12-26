import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OfflineService } from '../../core/offline/offline.service';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { NotesJob, NotesResult } from './notes-job';
import { SampledPiano } from './notes-piano';
import { NOTES_OFFLINE, NOTES_TOO_LONG } from './notes-errors';
import { MAX_SHEET_BARS, NotesPanel } from './notes-panel';
import { NotesToolService, seemsTight } from './notes-tool.service';
import { PIANO_SOURCE, NOTES_PLAYER } from './notes-playback';
import { PlayOptions } from './notes-player';
import { NOTES_RUNNER } from './notes-runner';
import { SoundNote } from './notes-sound';
import { STAFF } from './notes-staff';
import { PIANO_DECODE } from './piano-decode';
import { PianoJob, PianoResult } from './piano-job';
import { PIANO_FONT, PIANO_PDF } from './piano-pdf';
import { PIANO_RUNNER } from './piano-runner';
import { STT_DECODE } from './stt-tool.service';

const NOTES = [{ start: 0.5, end: 1, midi: 60 }, { start: 1, end: 1.5, midi: 61 }, { start: 1.5, end: 2.5, midi: 72 }];

describe('NotesPanel', () => {
  const decode = vi.fn();
  const runner = { run: vi.fn<(job: NotesJob, o: RunOptions) => Promise<NotesResult>>(), dispose: vi.fn() };
  const decodePiano = vi.fn();
  const pianoRunner = { run: vi.fn<(job: PianoJob, o: RunOptions) => Promise<PianoResult>>(), dispose: vi.fn() };
  const makePdf = vi.fn();
  const font = { url: 'https://morph.example/fonts/x.ttf', read: vi.fn(async () => new Uint8Array(1)) };
  const stats = { record: vi.fn(async () => undefined) };
  const online = signal(true);
  const staff = { load: vi.fn(async () => undefined), render: vi.fn(), clear: vi.fn(), drawn: vi.fn(() => ({ bars: Array.from({ length: 4 }, (_, i) => ({ x: i * 100, y: 0, width: 100, height: 50, line: 0 })), notes: [] })) };
  const makeStaff = vi.fn(async () => staff);
  const blobs: Blob[] = [];
  let at!: (s: number | null) => void;
  let clock: number | null = null;
  const tell = (s: number | null) => { clock = s; at(s); };
  const player = { now: () => clock, wake: vi.fn(), play: vi.fn((_n: readonly SoundNote[], o: PlayOptions) => tell(o.from ?? 0)), stop: vi.fn(() => tell(null)), dispose: vi.fn() };
  const sound = { saved: vi.fn(async () => false), load: vi.fn<() => Promise<SampledPiano>>(() => new Promise(() => undefined)) };

  beforeEach(() => {
    vi.clearAllMocks();
    online.set(true);
    blobs.length = 0;
    URL.createObjectURL = vi.fn((b: Blob) => `blob:${blobs.push(b)}`);
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('Worker', class {});
    decode.mockResolvedValue(new Float32Array(16000 * 3));
    runner.run.mockResolvedValue({ notes: NOTES });
    decodePiano.mockResolvedValue([new Float32Array(44100 * 3), new Float32Array(44100 * 3)]);
    pianoRunner.run.mockResolvedValue({ notes: NOTES.map((n) => ({ ...n, velocity: 50 })), pedals: [{ start: 0.5, end: 2 }], curves: { beat: new Float32Array(150), downbeat: new Float32Array(150) } });
    makePdf.mockImplementation(async (doc: Document, draw: (h: HTMLElement) => Promise<void>) => { await draw(doc.createElement('div')); return new Uint8Array(3); });
    TestBed.configureTestingModule({ providers: [
      { provide: PIANO_DECODE, useValue: decodePiano }, { provide: PIANO_RUNNER, useValue: pianoRunner }, { provide: PIANO_PDF, useValue: makePdf }, { provide: PIANO_FONT, useValue: font },
      { provide: STT_DECODE, useValue: decode }, { provide: NOTES_RUNNER, useValue: runner }, { provide: StatsService, useValue: stats },
      { provide: OfflineService, useValue: { online } }, { provide: STAFF, useValue: makeStaff },
      { provide: PIANO_SOURCE, useValue: sound }, { provide: NOTES_PLAYER, useValue: (f: typeof at) => { at = f; return player; } },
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
    await vi.waitFor(() => expect(p.el.textContent).not.toContain('the engine is downloaded'));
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
      [new ToolError('x', 'worker_crash'), 'ran out of memory'], [new ToolError('x', 'load_failed'), 'download was interrupted'], [new ToolError('secret', 'engine'), 'Finding notes did not work'], [new DOMException('x', 'EncodingError'), 'could not be read'],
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
    runner.run.mockRejectedValueOnce(new ToolError('x', 'load_failed'));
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

  it('draws the sheet only when it is asked for, first the start of a very long piece and then all of it', async () => {
    runner.run.mockResolvedValue({ notes: Array.from({ length: 2400 }, (_, i) => ({ start: i * 0.6, end: i * 0.6 + 0.5, midi: 60 })) });
    const p = await setup();
    await p.click('Find notes');
    expect(makeStaff).not.toHaveBeenCalled();
    expect(p.button('Bars').getAttribute('aria-pressed')).toBe('true');
    expect(p.el.querySelectorAll('tbody tr')).toHaveLength(200);
    await p.click('Sheet music');
    expect(p.el.querySelector('.roll')).toBeNull();
    await vi.waitFor(() => expect(staff.render).toHaveBeenCalledTimes(1));
    await p.f.whenStable();
    const bars = (call: number) => (staff.load.mock.calls as unknown as [string][])[call][0].match(/<measure /g)!.length;
    expect(bars(0)).toBe(MAX_SHEET_BARS);
    expect(p.el.textContent).toContain(`The first ${MAX_SHEET_BARS} of`);
    await p.click('Show all bars');
    await vi.waitFor(() => expect(staff.render).toHaveBeenCalledTimes(2));
    expect(bars(1)).toBeGreaterThan(MAX_SHEET_BARS);
    await p.f.whenStable();
    expect(p.button('Show all bars')).toBeUndefined();
    await p.click('Bars');
    expect(p.el.querySelector('.roll')).not.toBeNull();
    await p.click('Sheet music');
    expect(makeStaff).toHaveBeenCalledTimes(1);
    expect(staff.render).toHaveBeenCalledTimes(2);
  });

  it('keeps the result for another part until the next search, and drops it for another file', async () => {
    const p = await setup({ duration: 60 });
    await p.click('Find notes');
    const older = 'from the part you selected before';
    const change = async (name: string, v: unknown) => { p.f.componentRef.setInput(name, v); await p.f.whenStable(); };
    expect(p.el.textContent).not.toContain(older);
    await change('start', 2);
    expect(p.el.querySelector('#np-result')).not.toBeNull();
    expect(p.el.textContent).toContain(older);
    expect(p.el.querySelectorAll('a[download]')).toHaveLength(3);
    // The same part, written in another way.
    await change('start', 0);
    await change('end', 60);
    expect(p.el.textContent).not.toContain(older);
    await change('end', 30);
    let end!: (r: NotesResult) => void;
    runner.run.mockReturnValueOnce(new Promise((r) => (end = r)));
    await p.click('Find notes');
    expect(p.el.querySelector('#np-result')).toBeNull();
    end({ notes: NOTES.slice(1) });
    await vi.waitFor(async () => { await p.f.whenStable(); expect(p.el.querySelector('#np-result')!.textContent).toContain('Notes: 2'); });
    expect(p.el.textContent).not.toContain(older);
    await change('file', new File(['x'], 'other.mp3'));
    expect(p.el.querySelector('#np-result')).toBeNull();
    await p.click('Piano (accurate)');
    await p.click('One voice');
    expect(p.el.querySelector('#np-result')).toBeNull();
  });

  describe('playing', () => {
    const bars = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>('app-notes-bar-row button')];
    const pick = async (p: Awaited<ReturnType<typeof setup>>, id: string, name: string) => {
      const s = p.el.querySelector<HTMLSelectElement>(id)!;
      s.selectedIndex = [...s.options].findIndex((o) => o.text.trim() === name);
      expect(s.selectedIndex, name).toBeGreaterThanOrEqual(0);
      s.dispatchEvent(new Event('change'));
      await p.f.whenStable();
    };
    const lastPlay = () => player.play.mock.calls.at(-1)!;
    const settle = async (p: Awaited<ReturnType<typeof setup>>) => { await new Promise((r) => setTimeout(r)); await p.f.whenStable(); };
    /** Sixteen quarters at 120, from 0.5 s. */
    const tune = Array.from({ length: 16 }, (_, i) => ({ start: 0.5 + i / 2, end: 0.95 + i / 2, midi: 60 + (i % 5) }));
    async function found() {
      runner.run.mockResolvedValue({ notes: tune });
      const p = await setup();
      await p.click('Find notes');
      const input = p.el.querySelector<HTMLInputElement>('#np-bpm')!;
      input.value = '120';
      input.dispatchEvent(new Event('input'));
      await p.f.whenStable();
      return p;
    }

    it('starts from a bar, stops the recording and marks the bar that plays', async () => {
      const p = await found();
      const started = vi.fn();
      p.f.componentInstance.playStart.subscribe(started);
      expect(bars(p.el).map((b) => b.getAttribute('aria-label'))).toEqual([1, 2, 3, 4].map((n) => `Play from bar ${n}`));
      bars(p.el)[2].click();
      await settle(p);
      expect(started).toHaveBeenCalledTimes(1);
      expect(lastPlay()[1]).toMatchObject({ from: 4.5, rate: 1 });
      expect(bars(p.el).map((b) => b.getAttribute('aria-current'))).toEqual([null, null, 'true', null]);
      expect(p.el.querySelector('.bar-now')).not.toBeNull();
      tell(6.6);
      await p.f.whenStable();
      expect(bars(p.el)[3].getAttribute('aria-current')).toBe('true');
      await p.click('Pause');
      expect(bars(p.el)[3].getAttribute('aria-current')).toBe('true');
      await p.click('Play');
      await settle(p);
      expect(lastPlay()[1].from).toBe(6.6);
      bars(p.el)[0].click();
      await settle(p);
      expect(lastPlay()[1].from).toBeCloseTo(0.4); // the first note
    });
    it('counts the sound that the pedal holds in the length', async () => {
      const p = await found();
      const time = () => p.el.querySelector('.time')!.textContent;
      expect(time()).toBe('0:00 / 0:08');
      runner.run.mockResolvedValue({ notes: tune.slice(0, 13) });
      await p.click('Find notes');
      expect(time()).toBe('0:00 / 0:06');
      await pick(p, '#np-pedal', 'Down in every bar');
      expect(Number(time()!.slice(-1))).toBeGreaterThan(6);
    });
    it('keeps the place and goes on playing when the view changes, and plays from a bar of the sheet', async () => {
      const p = await found();
      await p.click('Play');
      await settle(p);
      tell(3);
      await p.click('Sheet music');
      await vi.waitFor(() => { p.f.detectChanges(); expect(p.el.querySelector('app-notes-sheet .now')).not.toBeNull(); });
      expect(player.play).toHaveBeenCalledTimes(1);
      expect(p.el.querySelector('.bar')!.textContent).toBe('Bar 2 of 4');
      p.el.querySelector('.page')!.dispatchEvent(new MouseEvent('click', { clientX: 350, clientY: 10, bubbles: true }));
      await settle(p);
      expect(lastPlay()[1].from).toBe(6.5);
      await p.click('Bars');
      expect(bars(p.el)[3].getAttribute('aria-current')).toBe('true');
    });
    it('pauses for the recording, and forgets the place with another result', async () => {
      const p = await found();
      bars(p.el)[2].click();
      await settle(p);
      p.f.componentInstance.pausePlaying();
      await p.f.whenStable();
      expect(p.button('Play')).toBeTruthy();
      expect(p.el.querySelector('.bar')!.textContent).toBe('Bar 3 of 4');
      await p.click('Piano (accurate)');
      await p.click('One voice');
      expect(p.el.querySelector('.bar')!.textContent).toBe('Bar 1 of 4');
      expect(p.el.querySelector('[aria-current]')).toBeNull();
    });
    it('goes from bar to bar, and plays from there when it plays', async () => {
      const p = await found();
      const next = () => p.el.querySelectorAll<HTMLButtonElement>('.step')[1].click();
      next();
      next();
      await settle(p);
      expect(player.play).not.toHaveBeenCalled();
      expect(bars(p.el)[2].getAttribute('aria-current')).toBe('true');
      await p.click('Play');
      await settle(p);
      expect(lastPlay()[1].from).toBe(4.5);
      next();
      await settle(p);
      expect(lastPlay()[1].from).toBe(6.5);
    });
    it('falls silent for another kind, another file and a new search', async () => {
      const p = await found();
      const playing = async () => { await p.click('Play'); await settle(p); tell(3); await p.f.whenStable(); expect(p.button('Pause')).toBeTruthy(); player.stop.mockClear(); player.play.mockClear(); };
      const silent = () => { expect(player.stop).toHaveBeenCalled(); expect(player.play).not.toHaveBeenCalled(); expect(clock).toBeNull(); };
      await playing();
      await p.click('Piano (accurate)');
      silent();
      await p.click('One voice');
      await playing();
      await p.click('Find notes');
      silent();
      await playing();
      p.f.componentRef.setInput('file', new File(['x'], 'other.mp3'));
      await settle(p);
      silent();
      expect(p.el.querySelector('#np-play')).toBeNull();
    });
    it('keeps the place and the repeated bars when the speed changes while they play', async () => {
      const p = await found();
      await p.click('Repeat bars');
      await p.click('Play');
      await settle(p);
      const { loop } = lastPlay()[1];
      tell(3);
      await pick(p, '#np-speed', '150%');
      await settle(p);
      expect(lastPlay()[1]).toMatchObject({ from: 3, rate: 1.5, loop });
      expect(p.button('Pause')).toBeTruthy();
    });
    it('does not start the sound again for the sheet, its size or full screen, and counts and stores nothing', async () => {
      const p = await found();
      const stored = JSON.stringify({ ...localStorage });
      stats.record.mockClear();
      await p.click('Play');
      await settle(p);
      tell(3);
      await p.click('Sheet music');
      await vi.waitFor(() => expect(staff.render).toHaveBeenCalledTimes(1));
      const size = async (name: string) => { p.el.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!.click(); await p.f.whenStable(); };
      await size('Larger');
      await vi.waitFor(() => expect(staff.render).toHaveBeenCalledTimes(2));
      expect(staff.render.mock.calls[1][0]).toBeGreaterThan(staff.render.mock.calls[0][0] as number);
      await size('Full screen');
      await size('Exit full screen');
      await p.click('Repeat bars');
      await p.click('Pause');
      await p.click('Bars');
      expect(player.play.mock.calls.length).toBeLessThanOrEqual(2); // the start, and once more for the repeated bars
      expect(stats.record).not.toHaveBeenCalled();
      expect(JSON.stringify({ ...localStorage })).toBe(stored);
    });
    describe('repeating bars', () => {
      const loop = () => lastPlay()[1].loop;
      const repeatOn = (p: Awaited<ReturnType<typeof setup>>) => p.button('Repeat bars').getAttribute('aria-pressed');
      it('starts with the bars from here on, and its ends can be moved', async () => {
        const p = await found();
        bars(p.el)[1].click();
        await settle(p);
        expect(loop()).toBeNull();
        await p.click('Repeat bars');
        await settle(p);
        expect(loop()).toMatchObject({ start: 2.5, end: 8.5 });
        expect(lastPlay()[1].from).toBe(2.5);
        expect(p.el.querySelectorAll('app-notes-bar-row .again')).toHaveLength(3);
        await pick(p, '#np-last', '2');
        await settle(p);
        expect(loop()).toMatchObject({ start: 2.5, end: 4.5 });
        await pick(p, '#np-first', '4'); // the last bar comes along, and so does the place
        await settle(p);
        expect(loop()).toMatchObject({ start: 6.5, end: 8.5 });
        expect(lastPlay()[1].from).toBe(6.5);
        expect(p.el.querySelector<HTMLSelectElement>('#np-last')!.selectedIndex).toBe(3);
        await p.click('Repeat bars');
        await settle(p);
        expect(loop()).toBeNull();
        expect(p.el.querySelector('#np-first')).toBeNull();
      });
      it('marks the last bar up to the end, not the one after it that is not played', async () => {
        const p = await found();
        await p.click('Repeat bars');
        await pick(p, '#np-last', '2');
        await p.click('Play');
        await settle(p);
        const bar = async (s: number) => { tell(s); await p.f.whenStable(); return p.el.querySelector('.bar')!.textContent; };
        expect(await bar(4.47)).toBe('Bar 2 of 4');
        await p.click('Repeat bars');
        expect(await bar(4.47)).toBe('Bar 3 of 4');
      });
      it('marks the first of the bars it had before when no place is marked', async () => {
        const p = await found();
        bars(p.el)[2].click();
        await settle(p);
        await p.click('Repeat bars');
        await p.click('Repeat bars');
        tell(null);
        await p.f.whenStable();
        expect(p.el.querySelector('.bar')!.textContent).toBe('Bar 1 of 4');
        await p.click('Repeat bars');
        expect(p.el.querySelector('.bar')!.textContent).toBe('Bar 3 of 4');
      });
      it('goes round with the buttons, and ends when a bar outside is chosen', async () => {
        const p = await found();
        await p.click('Repeat bars');
        await pick(p, '#np-last', '2');
        const [before, next] = p.el.querySelectorAll<HTMLButtonElement>('.step');
        const bar = () => p.el.querySelector('.bar')!.textContent;
        before.click();
        await p.f.whenStable();
        expect(bar()).toBe('Bar 2 of 4');
        next.click();
        await p.f.whenStable();
        expect(bar()).toBe('Bar 1 of 4');
        bars(p.el)[1].click();
        await settle(p);
        expect(repeatOn(p)).toBe('true');
        bars(p.el)[3].click();
        await settle(p);
        expect(repeatOn(p)).toBe('false');
        expect(loop()).toBeNull();
        expect(p.el.querySelector('.off')!.textContent).toContain('Repeating is off');
        // The same bars again, when the place is in them.
        bars(p.el)[0].click();
        await settle(p);
        await p.click('Repeat bars');
        expect(p.el.querySelector<HTMLSelectElement>('#np-last')!.selectedIndex).toBe(1);
      });
      it('stays within the bars that are left after another time signature', async () => {
        const p = await found();
        bars(p.el)[3].click();
        await settle(p);
        await p.click('Repeat bars');
        await pick(p, '#np-time', '12/8');
        await settle(p);
        expect(bars(p.el)).toHaveLength(3);
        expect(loop()).toMatchObject({ start: 6.5, to: Infinity });
      });
    });
    it('moves through the bars with the arrow keys, as one stop for Tab', async () => {
      const p = await found();
      document.body.append(p.el);
      const stops = () => bars(p.el).map((b) => b.tabIndex);
      expect(stops()).toEqual([0, -1, -1, -1]);
      const press = async (key: string) => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await p.f.whenStable(); return bars(p.el).indexOf(document.activeElement as HTMLButtonElement); };
      bars(p.el)[0].focus();
      expect([await press('ArrowRight'), await press('End'), await press('ArrowRight'), await press('ArrowLeft')]).toEqual([1, 3, 3, 2]);
      expect(stops()).toEqual([-1, -1, 0, -1]);
      expect(await press('Home')).toBe(0);
      p.el.remove();
    });
    it('writes the sheet music with another time signature, upbeat and key', async () => {
      const p = await found();
      const xml = async () => blobs.filter((b) => b.type.includes('musicxml')).at(-1)!.text();
      await pick(p, '#np-time', '3/4');
      expect(bars(p.el)).toHaveLength(6);
      expect(await xml()).toContain('<beats>3</beats>');
      await pick(p, '#np-upbeat', '1');
      bars(p.el)[1].click();
      await settle(p);
      expect(lastPlay()[1].from).toBe(1);
      await pick(p, '#np-key', 'E♭ / Cm (3♭)');
      expect(await xml()).toContain('<fifths>-3</fifths>');
      await pick(p, '#np-time', '4/4');
      expect(p.el.querySelector<HTMLSelectElement>('#np-upbeat')!.selectedIndex).toBe(0);
      expect(bars(p.el)).toHaveLength(4);
    });
    it('plays a melody rather loud and without pedal, and changes that while it plays', async () => {
      const p = await found();
      expect([...p.el.querySelector<HTMLSelectElement>('#np-dynamics')!.options].map((o) => o.text)).not.toContain('As in the recording');
      await p.click('Play');
      await settle(p);
      expect(lastPlay()[0][0]).toEqual({ midi: 60, start: 0.5, end: 0.95, velocity: 76 });
      tell(3);
      await pick(p, '#np-dynamics', 'Loud (f)');
      await settle(p);
      expect(lastPlay()[0][0].velocity).toBe(96);
      expect(lastPlay()[1].from).toBe(3);
      await pick(p, '#np-pedal', 'Down in every bar');
      await settle(p);
      expect(lastPlay()[0][0].end).toBe(2.5);
      await pick(p, '#np-speed', '50%');
      await settle(p);
      expect(lastPlay()[1].rate).toBe(0.5);
    });
    it('says how large the piano sound is, shows the download and lets the person stop it', async () => {
      const p = await found();
      expect(p.el.textContent).toContain('a piano sound (about 6.9 MB) is downloaded from this site');
      await p.click('Play');
      await settle(p);
      expect(p.el.querySelector('#np-sound')!.textContent).toContain('you hear a plain tone');
      expect(p.el.querySelector('#np-tone')).toBeNull();
      await p.click('Cancel download');
      expect(p.el.querySelector('#np-sound')).toBeNull();
      expect(p.el.querySelector('#np-tone')!.textContent).toBe('You hear a plain tone. To hear a piano, get the piano sound.');
      expect(p.button('Get the piano sound (6.9 MB)').getAttribute('aria-describedby')).toBe('np-tone');
      await p.click('Get the piano sound (6.9 MB)');
      expect(sound.load).toHaveBeenCalledTimes(2);
    });
    it('groups the settings by what they change, the sound right after Play and the files last', async () => {
      const p = await found();
      const order = (sel: string) => [...p.el.querySelectorAll(sel)].map((e) => e.id || e.className);
      const all = '#np-play, h3, #np-speed, #np-dynamics, #np-pedal, #np-bpm, #np-time, #np-upbeat, #np-key, a[download$=".mid"]';
      expect(order(all)).toEqual(['np-play', 'np-sound-title', 'np-speed', 'np-dynamics', 'np-pedal', 'np-bars-title', 'np-bpm', 'np-time', 'np-upbeat', 'np-key', 'btn primary']);
      expect([...p.el.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['Sound', 'Sheet music and bars']);
      await p.click('Piano (accurate)');
      await p.click('Find notes');
      expect(order(all)).toEqual(['np-play', 'np-sound-title', 'np-bpm', 'np-dynamics', 'np-pedal', 'np-bars-title', 'np-time', 'np-key', 'btn primary']);
    });
    it('counts the upbeat in eighths when the time signature does', async () => {
      const p = await found();
      const names = () => [...p.el.querySelector<HTMLSelectElement>('#np-upbeat')!.options].map((o) => o.text.trim());
      const label = () => p.el.querySelector('#np-upbeat')!.closest('label')!.textContent;
      expect(label()).toContain('Beats before the first whole bar');
      expect(names()).toEqual(['0', '0.5', '1', '1.5', '2', '2.5', '3', '3.5']);
      await pick(p, '#np-time', '6/8');
      expect(label()).toContain('Eighth notes before the first whole bar');
      expect(names()).toEqual(['0', '1', '2', '3', '4', '5']);
      await pick(p, '#np-upbeat', '2'); // two eighths are one quarter
      bars(p.el)[1].click();
      await settle(p);
      expect(lastPlay()[1].from).toBe(1);
      await p.click('Piano (accurate)');
      await p.click('Find notes');
      await pick(p, '#np-time', '12/8');
      expect(names()).toEqual(['0', '3', '6', '9']);
    });
    it('says nothing about a download when the piano sound is saved', async () => {
      sound.saved.mockResolvedValue(true);
      const p = await found();
      expect(p.el.textContent).toContain('Choose a bar to play from there.');
      expect(p.el.textContent).not.toContain('a piano sound (about');
      sound.saved.mockResolvedValue(false);
    });
    it('does not start the sound again for what is only seen', async () => {
      const p = await found();
      await p.click('Play');
      await settle(p);
      for (const [id, name] of [['#np-key', 'E♭ / Cm (3♭)'], ['#np-time', '3/4'], ['#np-upbeat', '1']]) await pick(p, id, name);
      await p.click('Half tempo');
      await settle(p);
      expect(player.play).toHaveBeenCalledTimes(1);
      await pick(p, '#np-pedal', 'Down in every bar');
      await pick(p, '#np-time', '4/4'); // now the bars are heard
      await settle(p);
      expect(player.play).toHaveBeenCalledTimes(3);
    });
    it('writes the chosen time signature and key into the MIDI file', async () => {
      const p = await found();
      await pick(p, '#np-time', '6/8');
      await pick(p, '#np-key', 'E♭ / Cm (3♭)');
      const midi = [...new Uint8Array(await blobs.filter((b) => b.type === 'audio/midi').at(-1)!.arrayBuffer())];
      expect(midi.slice(29, 42)).toEqual([0, 0xff, 0x58, 4, 6, 3, 36, 8, 0, 0xff, 0x59, 2, 253]);
    });
    it('keeps the focus of the keyboard when the progress of the piano sound goes away', async () => {
      let done!: () => void;
      let fail!: () => void;
      sound.load.mockImplementation(() => new Promise((r, no) => { done = () => r({ prepare: async () => undefined, voice: () => 0 } as unknown as SampledPiano); fail = () => no(new Error('x')); }));
      const p = await found();
      document.body.append(p.el);
      const later = async () => { await settle(p); await new Promise((r) => setTimeout(r, 5)); };
      await p.click('Play');
      await later();
      p.button('Cancel download').focus();
      await p.click('Cancel download');
      await later();
      expect(document.activeElement?.id).toBe('np-get-sound');
      p.button('Get the piano sound (6.9 MB)').click();
      await later();
      expect(document.activeElement?.id).toBe('np-sound');
      fail();
      await later();
      expect(document.activeElement?.id).toBe('np-get-sound');
      p.button('Get the piano sound (6.9 MB)').click();
      await later();
      done();
      await later();
      expect(document.activeElement?.id).toBe('np-play');
      p.el.remove();
      sound.load.mockImplementation(() => new Promise(() => undefined));
    });
    it('plays a piano recording as it was, and its tempo changes only the speed', async () => {
      const p = await setup();
      await p.click('Piano (accurate)');
      await p.click('Find notes');
      await p.click('Play');
      await settle(p);
      const [notes, options] = lastPlay();
      expect(notes.map((n) => n.velocity)).toEqual([50, 50, 50]);
      expect(notes.map((n) => n.end)).toEqual([2, 2, 2.5]); // held by the recorded pedal
      expect(options.rate).toBe(1);
      const files = blobs.length;
      await p.click('Half tempo');
      await settle(p);
      expect(lastPlay()[1].rate).toBe(0.5);
      expect(blobs).toHaveLength(files);
      expect(p.el.querySelector('#np-upbeat')).toBeNull();
      await pick(p, '#np-time', '3/4');
      expect(await blobs.filter((b) => b.type.includes('musicxml')).at(-1)!.text()).toContain('<beats>3</beats>');
      expect(p.el.querySelector('#np-upbeat')).not.toBeNull();
      await pick(p, '#np-pedal', 'No pedal');
      await settle(p);
      expect(lastPlay()[0].map((n) => n.end)).toEqual([1, 1.5, 2.5]);
    });
  });

  it('cannot start while the times are wrong', async () => {
    const p = await setup({ blocked: true });
    expect(p.button('Find notes').disabled).toBe(true);
  });

  describe('for a piano', () => {
    async function piano(inputs: Record<string, unknown> = {}) {
      const p = await setup(inputs);
      expect(p.button('One voice').getAttribute('aria-pressed')).toBe('true');
      await p.click('Piano (accurate)');
      return p;
    }
    it('says what it needs', async () => {
      const p = await piano();
      expect(p.el.textContent).toContain('about 2.5 GB of free memory');
      expect(p.el.textContent).toContain('about 83 MB');
      expect(p.el.textContent).not.toContain('This device may not have enough memory');
    });
    it('warns a device with little memory', async () => {
      const own = Object.getOwnPropertyDescriptor(navigator, 'deviceMemory');
      Object.defineProperty(navigator, 'deviceMemory', { value: 4, configurable: true });
      try { expect((await piano()).el.textContent).toContain('This device may not have enough memory'); }
      finally { if (own) Object.defineProperty(navigator, 'deviceMemory', own); else delete (navigator as unknown as Record<string, unknown>)['deviceMemory']; }
    });
    it('takes an iPad that says it is a Mac for a device with little memory', () => {
      const userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
      expect(seemsTight({ userAgent, maxTouchPoints: 5 })).toBe(true);
      expect(seemsTight({ userAgent, maxTouchPoints: 0 })).toBe(false);
      expect(seemsTight({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 10, deviceMemory: 8 })).toBe(false);
      expect(seemsTight({ userAgent: 'Mozilla/5.0 (Linux; Android 16)' })).toBe(true);
    });
    it('says how long it takes only after a tenth of the work', async () => {
      pianoRunner.run.mockImplementation((_j, o) => new Promise((_r, reject) => { o.onEvent!({ type: 'stage', stage: 'running' }); o.signal!.addEventListener('abort', () => reject(new ToolAbortedError())); }));
      const p = await piano();
      await p.click('Find notes');
      const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 30_000);
      const at = async (f: number) => { pianoRunner.run.mock.calls[0][1].onProgress!(f); await p.f.whenStable(); return p.el.textContent; };
      expect(await at(0.09)).not.toContain('left.');
      expect(await at(0.1)).toMatch(/About .+ left\./);
      now.mockRestore();
      await p.click('Cancel');
    });
    it('uses the piano model with both channels, one thread on a page that is not isolated, and ends the worker', async () => {
      const p = await piano();
      await p.click('Find notes');
      expect(runner.run).not.toHaveBeenCalled();
      const [job] = pianoRunner.run.mock.calls[0];
      expect(job.channels).toHaveLength(2);
      expect(job.threads).toBe(1);
      expect(job.ortMjs).toMatch(/^\/ort\/[^/]+\/threads\//);
      expect(JSON.stringify({ ...job, channels: [] })).not.toMatch(/Smith|https?:/);
      expect(pianoRunner.dispose).toHaveBeenCalled();
      expect(p.el.querySelector('#np-result')!.textContent).toBe('Notes: 3, from C4 to C5');
    });
    it('loads the font of the PDF with the first search, works without it, and counts it as part of what is saved', async () => {
      font.read.mockRejectedValueOnce(new Error('offline'));
      const p = await piano();
      expect(font.read).not.toHaveBeenCalled();
      await p.click('Find notes');
      expect(font.read).toHaveBeenCalledTimes(1);
      expect(p.el.querySelector('#np-result')).not.toBeNull();
      const service = p.f.debugElement.injector.get(NotesToolService);
      let missing = font.url;
      vi.stubGlobal('caches', { match: async (u: string) => (u === missing ? undefined : new Response('')) });
      expect(await service.saved('piano')).toBe(false);
      expect(await service.saved('melody')).toBe(true);
      missing = '';
      expect(await service.saved('piano')).toBe(true);
    });
    it('marks the sheet as a draft and offers a PDF', async () => {
      const p = await piano();
      await p.click('Find notes');
      expect(p.el.querySelector('.draft')!.textContent).toContain('Draft');
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
      const names: string[] = [];
      p.button('Download PDF').click();
      await vi.waitFor(() => expect(names).toEqual(['Song for Mr.Smith.pdf']));
      click.mockRestore();
      expect(makeStaff).toHaveBeenCalledWith(expect.anything(), 'A4');
      expect(staff.load).toHaveBeenCalledWith(expect.stringContaining('<staves>2</staves>'));
      expect(makePdf.mock.calls[0][2]).toBe('Draft made from a recording with Morph');
      expect(makePdf.mock.calls[0][3]).toBe('Song for Mr.Smith');
      expect(stats.record).toHaveBeenLastCalledWith({ tool: 'audio', converter: 'mp3-to-notes', inputExt: 'mp3', sizeBytes: 1234, outputExt: 'pdf' });
    });
    it('says so when the PDF fails, and that is over when the kind changes', async () => {
      makePdf.mockRejectedValue(new Error('x'));
      const p = await piano();
      await p.click('Find notes');
      p.button('Download PDF').click();
      await vi.waitFor(() => expect(p.el.querySelector('[role=alert]')?.textContent).toContain('The PDF could not be made'));
      await p.click('One voice');
      expect(p.el.querySelector('#np-result')).toBeNull();
      await p.click('Piano (accurate)');
      expect(p.el.querySelector('[role=alert]')).toBeNull();
    });
    it('keeps the last result of each kind, with its tempo and what was counted', async () => {
      const p = await piano();
      const result = () => p.el.querySelector('#np-result')?.textContent;
      const saveMidi = () => { const a = p.el.querySelector<HTMLAnchorElement>('a[download$=".mid"]')!; a.addEventListener('click', (e) => e.preventDefault()); a.click(); };
      await p.click('Find notes');
      saveMidi();
      await p.click('One voice');
      expect(result()).toBeUndefined();
      runner.run.mockResolvedValue({ notes: NOTES.slice(1) });
      await p.click('Find notes');
      const bpm = () => p.el.querySelector<HTMLInputElement>('#np-bpm')!.value;
      const before = bpm();
      await p.click('Half tempo');
      const half = bpm();
      expect(half).not.toBe(before);
      await p.click('Piano (accurate)');
      expect(result()).toContain('Notes: 3');
      expect(p.el.querySelector('.draft')).not.toBeNull();
      const counted = stats.record.mock.calls.length;
      saveMidi();
      expect(stats.record).toHaveBeenCalledTimes(counted);
      await p.click('One voice');
      expect(result()).toContain('Notes: 2');
      expect(bpm()).toBe(half);
      expect(pianoRunner.run).toHaveBeenCalledTimes(1);
    });
    it('still saves a PDF that was asked for before a look at the other kind', async () => {
      let end!: () => void;
      makePdf.mockReturnValueOnce(new Promise((r) => (end = () => r(new Uint8Array(3)))));
      const names: string[] = [];
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
      const p = await piano();
      await p.click('Find notes');
      p.button('Download PDF').click();
      await vi.waitFor(() => expect(makePdf).toHaveBeenCalled());
      await p.click('One voice');
      end();
      await vi.waitFor(() => expect(names).toEqual(['Song for Mr.Smith.pdf']));
      click.mockRestore();
      await p.click('Piano (accurate)');
      expect(p.el.textContent).not.toContain('Making the PDF');
    });
  });
});
