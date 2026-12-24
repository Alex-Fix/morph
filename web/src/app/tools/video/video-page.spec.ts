import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { dropFiles, zoneError, zoneName, zoneSaid } from '../../shared/file-drop.testing';
import { FFMPEG_NOTICE_URL } from '../../shared/ffmpeg/ffmpeg-assets';
import { VideoPage } from './video-page';
import { VIDEO_RUNNER } from './video-runner';
import { VideoToolService } from './video-tool.service';

describe('Video page tabs', () => {
  it('keep the times and the result of Trim while Convert is shown', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x/1');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    HTMLMediaElement.prototype.pause = () => undefined;
    HTMLMediaElement.prototype.load = () => undefined;
    const trim = vi.fn(async () => ({ blob: new Blob(['abc'], { type: 'video/mp4' }), seconds: 2, extraSeconds: 0 }));
    TestBed.configureTestingModule({ providers: [provideRouter([])] }).overrideComponent(VideoPage, { set: { providers: [{ provide: VideoToolService, useValue: { trim, engineMissing: signal(false) } }] } });
    const f = TestBed.createComponent(VideoPage);
    const el = f.nativeElement as HTMLElement;
    const pick = async (name: string) => {
      const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', { value: [new File(['x'], name, { type: 'video/mp4' })], configurable: true });
      input.dispatchEvent(new Event('change'));
      await f.whenStable();
    };
    const tab = async (i: number) => { el.querySelectorAll<HTMLButtonElement>('.modes button')[i].click(); await f.whenStable(); };
    await f.whenStable();
    await pick('a.mp4');
    expect(el.querySelector('app-video-trim-panel')).toBeNull();
    await tab(1);
    const start = el.querySelector<HTMLInputElement>('.time input')!;
    start.value = '3';
    start.dispatchEvent(new Event('input'));
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('app-video-trim-panel .btn.primary')!.click();
    await f.whenStable();
    await tab(0);
    expect(el.querySelector<HTMLElement>('app-video-trim-panel')!.hidden).toBe(true);
    expect(el.querySelector('[role=radiogroup]')).not.toBeNull();
    await tab(1);
    expect(el.querySelector<HTMLElement>('app-video-trim-panel')!.hidden).toBe(false);
    expect(el.querySelector<HTMLInputElement>('.time input')!.value).toBe('3');
    expect(el.querySelector('a[download]')).not.toBeNull();
    // Another video starts from the beginning.
    await tab(0);
    await pick('b.mp4');
    expect(el.querySelector('app-video-trim-panel')).toBeNull();
    vi.restoreAllMocks();
  });

  it('moves the focus to the converted video, and brings the message about a wrong file into view', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x/1');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const convert = vi.fn(async () => ({ blob: new Blob(['abc'], { type: 'video/mp4' }) }));
    TestBed.configureTestingModule({ providers: [provideRouter([])] }).overrideComponent(VideoPage, { set: { providers: [{ provide: VideoToolService, useValue: { convert, engineMissing: signal(false) } }] } });
    const f = TestBed.createComponent(VideoPage);
    const el = f.nativeElement as HTMLElement;
    const page = f.componentInstance as any;
    document.body.append(el);
    page.load(new File(['x'], 'a.mp4', { type: 'video/mp4' }));
    await f.whenStable();
    await page.convert();
    await f.whenStable();
    const area = el.querySelector('[data-result-area]')!;
    expect(area.querySelector('a[download]')).not.toBeNull();
    expect(document.activeElement).toBe(area);
    page.load(new File(['x'], 'a.txt', { type: 'text/plain' }));
    const scrolled = vi.fn();
    const proto = Element.prototype as { scrollIntoView?: unknown };
    const old = proto.scrollIntoView;
    proto.scrollIntoView = scrolled;
    await f.whenStable();
    proto.scrollIntoView = old;
    expect(scrolled.mock.contexts).toEqual([el.querySelector('[role=alert]')]);
    el.remove();
    vi.restoreAllMocks();
  });
});

describe('Video page licence line', () => {
  it('names FFmpeg and its licence, and links to the notice on this site', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(VideoPage);
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const link = el.querySelector<HTMLAnchorElement>(`a[href="${FFMPEG_NOTICE_URL}"]`)!;
    expect(link.textContent).toBe('Licences and source');
    expect(link.rel).toContain('noopener');
    expect(link.closest('p')!.textContent).toContain('FFmpeg, a separate program under the GNU GPL');
  });
});

describe('Video page files', () => {
  it('takes drops anywhere, keeps the video and its result after a bad one, and ignores drops while it converts', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x/1');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const record = vi.fn(async (_: object) => undefined);
    let finish!: (r: unknown) => void;
    const run = vi.fn(() => new Promise((r) => { finish = r; }));
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: VIDEO_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record } }] });
    const f = TestBed.createComponent(VideoPage);
    const el = f.nativeElement as HTMLElement;
    document.body.append(el);
    await f.whenStable();
    const mp4 = (name: string) => new File(['x'], name, { type: 'video/mp4' });
    // Of a mixed drop, the first video opens.
    dropFiles(document.body, new File(['x'], 'a.txt', { type: 'text/plain' }), mp4('secret-one.mp4'));
    await f.whenStable();
    expect([zoneName(el), zoneSaid(el)]).toEqual(['secret-one.mp4', '“secret-one.mp4” opened.']);
    expect(el.textContent).toContain('Only one file can be open here.');
    const convert = [...el.querySelectorAll<HTMLButtonElement>('button.primary')].find((b) => b.textContent === 'Convert')!;
    convert.click();
    await vi.waitFor(() => expect(run).toHaveBeenCalled());
    await f.whenStable();
    expect(dropFiles(document.body, mp4('secret-two.mp4'))).toBe(true);
    finish({ blob: new Blob(['abc'], { type: 'video/mp4' }) });
    await vi.waitFor(async () => { await f.whenStable(); expect(el.querySelector('a[download]')).not.toBeNull(); });
    expect(zoneName(el)).toBe('secret-one.mp4');
    dropFiles(document.body, new File([], 'secret-empty.mp4', { type: 'video/mp4' }));
    await f.whenStable();
    expect(zoneError(el)).toBe('“secret-empty.mp4” was not opened. That file is empty. “secret-one.mp4” is still open.');
    expect(el.querySelector('a[download]')).not.toBeNull();
    dropFiles(document.body, mp4('secret-two.mp4'));
    await f.whenStable();
    expect([zoneName(el), zoneError(el), el.querySelector('a[download]')]).toEqual(['secret-two.mp4', undefined, null]);
    expect(record).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
    el.remove();
    vi.restoreAllMocks();
  });
});
