import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../../core/files/file-handoff';
import { StatsService } from '../../core/stats/stats.service';
import { dropFiles, pickFiles, zoneError, zoneName } from '../../shared/file-drop.testing';
import { FFMPEG_NOTICE_URL } from '../../shared/ffmpeg/ffmpeg-assets';
import { AUDIO_RUNNER } from './audio-runner';
import { AudioPage } from './audio-page';
import { AudioToolService } from './audio-tool.service';

async function setup(missing: boolean) {
  const engineMissing = signal(missing);
  TestBed.configureTestingModule({ providers: [provideRouter([])] }).overrideComponent(AudioPage, { set: { providers: [{ provide: AudioToolService, useValue: { engineMissing } }] } });
  const f = TestBed.createComponent(AudioPage);
  const el = f.nativeElement as HTMLElement;
  await f.whenStable();
  return {
    engineMissing, el,
    stable: () => f.whenStable(),
    notices: () => [...el.querySelectorAll('[role=status].err')].filter((n) => n.textContent!.includes('conversion engine is not saved')).length,
    tab: async (i: number) => { el.querySelectorAll<HTMLButtonElement>('.segmented button')[i].click(); await f.whenStable(); },
    pick: async () => {
      const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.wav', { type: 'audio/wav' })], configurable: true });
      input.dispatchEvent(new Event('change'));
      await f.whenStable();
    },
  };
}

describe('Audio page notice about the missing engine', () => {
  it('shows once on Convert, before and after a file is chosen, and never on Transcribe', async () => {
    const p = await setup(true);
    expect(p.notices()).toBe(1);
    expect(p.el.querySelector('p.err a[href="/offline"]')).not.toBeNull();
    await p.tab(1);
    expect(p.notices()).toBe(0);
    await p.tab(0);
    await p.pick();
    expect(p.el.querySelector('.zone.open')).not.toBeNull();
    expect(p.notices()).toBe(1);
    await p.tab(1);
    expect(p.notices()).toBe(0);
    await p.tab(0);
    p.engineMissing.set(false);
    await p.stable();
    expect(p.notices()).toBe(0);
  });
  it('does not show when the engine is there', async () => {
    const p = await setup(false);
    expect(p.notices()).toBe(0);
    await p.pick();
    expect(p.notices()).toBe(0);
  });
});

describe('AudioPage result', () => {
  afterEach(() => vi.restoreAllMocks());

  it('moves the focus to the converted audio and describes it', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    const run = vi.fn(async () => ({ blob: new Blob(['abc']) }));
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AUDIO_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record: async () => undefined } }] });
    TestBed.overrideProvider(FileHandoff, { useValue: { takeWithMode: () => ({ files: [new File(['x'], 'a.wav', { type: 'audio/wav' })] }) } });
    const f = TestBed.createComponent(AudioPage);
    const el = f.nativeElement as HTMLElement;
    document.body.append(el);
    await f.whenStable();
    [...el.querySelectorAll<HTMLButtonElement>('button.primary')].find((b) => b.textContent === 'Convert')!.click();
    await vi.waitFor(async () => { await f.whenStable(); expect(document.activeElement).toBe(el.querySelector('[data-result-area]')); });
    const area = document.activeElement!;
    expect(area.querySelector('a[download]')).not.toBeNull();
    expect(el.querySelector(`#${area.getAttribute('aria-describedby')}`)!.textContent).toContain('3 B');
    el.remove();
  });
});

describe('Audio page licence line', () => {
  it('names FFmpeg and its licence, and links to the notice on this site', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(AudioPage);
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const link = el.querySelector<HTMLAnchorElement>(`a[href="${FFMPEG_NOTICE_URL}"]`)!;
    expect(link.textContent).toBe('Licences and source');
    expect(link.rel).toContain('noopener');
    expect(link.closest('p')!.textContent).toContain('FFmpeg, a separate program under the GNU GPL');
  });
});

describe('Audio page files', () => {
  const wav = (name: string, content = 'x') => new File(content ? [content] : [], name, { type: 'audio/wav' });

  it('keeps the file, its times and its result when another one is refused', async () => {
    const run = vi.fn(async () => ({ blob: new Blob(['abc']) }));
    const record = vi.fn(async (_: object) => undefined);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AUDIO_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record } }] });
    const f = TestBed.createComponent(AudioPage);
    const el = f.nativeElement as HTMLElement;
    document.body.append(el);
    await f.whenStable();
    pickFiles(el, new File(['x'], 'notes.txt', { type: 'text/plain' }));
    await f.whenStable();
    expect(zoneError(el)).toBe('“notes.txt” was not opened. Please choose an audio or video file.');
    pickFiles(el, wav('secret-a.wav'));
    await f.whenStable();
    expect([zoneError(el), zoneName(el)]).toEqual([undefined, 'secret-a.wav']);
    const start = el.querySelector<HTMLInputElement>('input[placeholder="0:00"]')!;
    start.value = '0.5';
    start.dispatchEvent(new Event('input'));
    await f.whenStable();
    [...el.querySelectorAll<HTMLButtonElement>('button.primary')].find((b) => b.textContent === 'Convert')!.click();
    await vi.waitFor(async () => { await f.whenStable(); expect(el.querySelector('a[download]')).not.toBeNull(); });
    expect(dropFiles(document.body, wav('secret-empty.wav', ''))).toBe(true);
    await f.whenStable();
    expect(zoneError(el)).toBe('“secret-empty.wav” was not opened. That file is empty. “secret-a.wav” is still open.');
    expect(el.querySelector('a[download]')).not.toBeNull();
    expect(start.value).toBe('0.5');
    dropFiles(el, wav('secret-b.wav'));
    await f.whenStable();
    expect([zoneError(el), zoneName(el), el.querySelector('a[download]')]).toEqual([undefined, 'secret-b.wav', null]);
    expect(record).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
    el.remove();
    vi.restoreAllMocks();
  });
});
