import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DICTS } from '../../core/i18n/test-dicts';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { VideoToolService } from './video-tool.service';
import { VideoTrimPanel } from './video-trim-panel';

const trim = vi.fn();
let urls: Set<string>;

async function open(file = new File(['x'], 'clip.mp4', { type: 'video/mp4' })) {
  TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: VideoToolService, useValue: { trim, engineMissing: signal(false) } }] });
  const f = TestBed.createComponent(VideoTrimPanel);
  f.componentRef.setInput('file', file);
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  const button = (text: string) => Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === text);
  const type = async (i: number, v: string) => {
    const input = el.querySelectorAll<HTMLInputElement>('.time input')[i];
    input.value = v;
    input.dispatchEvent(new Event('input'));
    await f.whenStable();
  };
  const click = async (text: string) => { button(text)!.click(); await f.whenStable(); };
  const loaded = async (duration: number, width = 640) => {
    const v = el.querySelector('video')!;
    Object.defineProperty(v, 'duration', { value: duration, configurable: true });
    Object.defineProperty(v, 'videoWidth', { value: width, configurable: true });
    v.dispatchEvent(new Event('loadedmetadata'));
    await f.whenStable();
    return v;
  };
  return { f, el, button, type, click, loaded, text: () => el.textContent!.replace(/\s+/g, ' ') };
}

beforeEach(() => {
  trim.mockReset();
  urls = new Set();
  let n = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => { const u = `blob:x/${++n}`; urls.add(u); return u; });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => void urls.delete(u));
  HTMLMediaElement.prototype.pause = () => undefined;
  HTMLMediaElement.prototype.load = () => undefined;
});
afterEach(() => vi.restoreAllMocks());

const result = (extraSeconds: number | null = 0) => ({ blob: new Blob(['abc'], { type: 'video/mp4' }), seconds: 7.2, extraSeconds });

describe('Trim tab', () => {
  it('needs a part before it can trim, and checks the times', async () => {
    const p = await open();
    expect(p.button('Trim video')!.disabled).toBe(true);
    expect(p.text()).toContain('Choose a start or an end first.');
    await p.type(0, '5');
    expect(p.button('Trim video')!.disabled).toBe(false);
    await p.type(1, '4');
    expect(p.el.querySelector('[role=alert]')!.textContent).toContain('The end must be later');
    expect(p.button('Trim video')!.disabled).toBe(true);
    await p.type(1, 'abc');
    expect(p.el.querySelector('[role=alert]')!.textContent).toBe('Use seconds (90) or minutes:seconds (1:30).');
  });
  it('refuses a start after the end, and a part that is the whole video', async () => {
    const p = await open();
    await p.loaded(20);
    await p.type(0, '25');
    expect(p.el.querySelector('[role=alert]')!.textContent).toContain('after the end of the file');
    await p.type(0, '0');
    await p.type(1, '20');
    expect(p.button('Trim video')!.disabled).toBe(true);
  });
  it('takes the times from the player', async () => {
    const p = await open();
    const v = await p.loaded(20);
    v.currentTime = 7.41;
    await p.click('Start here');
    v.currentTime = 12.48;
    await p.click('End here');
    expect(Array.from(p.el.querySelectorAll<HTMLInputElement>('.time input'), (i) => i.value)).toEqual(['0:07.5', '0:12.4']);
    expect(p.el.querySelectorAll('[role=slider]').length).toBe(2);
    expect(p.el.querySelector('.wave')!.getAttribute('aria-label')).toBe('Timeline');
  });
  it('makes a quick cut by default and says when the result starts early', async () => {
    trim.mockResolvedValue(result(2.6));
    const p = await open();
    await p.type(0, '7.4');
    await p.type(1, '12');
    await p.click('Trim video');
    expect(trim.mock.calls[0].slice(1, 3)).toEqual([{ start: 7.4, end: 12 }, false]);
    expect(p.text()).toContain('about 2.6 s longer');
    expect(p.text()).toContain('MP4 · 0:07.2 · 3 B');
    expect(p.el.querySelector('a[download]')!.getAttribute('download')).toBe('clip-trimmed.mp4');
    await p.click('Use the exact cut');
    expect(trim.mock.calls[1][2]).toBe(true);
  });
  it('warns without a number when the length of the file is unknown, but not for a part from the very beginning', async () => {
    trim.mockResolvedValue(result(null));
    const p = await open();
    await p.type(0, '2');
    await p.click('Trim video');
    expect(p.text()).toContain('may start before the time you chose');
    const outcome = p.el.querySelector('.outcome')!;
    expect(outcome.getAttribute('aria-describedby')!.split(' ').map((id) => p.el.querySelector(`#${id}`)!.textContent).join(' ')).toContain('may start before');
    await p.type(0, '');
    await p.type(1, '3');
    await p.click('Trim video');
    expect(p.text()).not.toContain('may start before');
  });
  it('shows no warning after an exact cut', async () => {
    trim.mockResolvedValue(result(0));
    const p = await open();
    await p.type(0, '2');
    p.el.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await p.click('Trim video');
    expect(p.el.querySelector('.outcome')!.getAttribute('aria-describedby')).toBe('trim-summary');
    expect(p.button('Use the exact cut')).toBeUndefined();
  });
  it('shows the frame of a typed time, hides the summary while a time is wrong, and trims with Enter', async () => {
    trim.mockResolvedValue(result());
    const p = await open();
    const v = await p.loaded(20);
    await p.type(1, '9');
    expect(v.currentTime).toBe(9);
    await p.type(0, '4.5');
    expect(v.currentTime).toBe(4.5);
    expect(p.text()).toContain('Selected: 0:04.5 to 0:09');
    await p.type(0, '12');
    expect(p.text()).not.toContain('Selected:');
    const enter = async () => { p.el.querySelector('.time input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); await p.f.whenStable(); };
    await enter();
    expect(trim).not.toHaveBeenCalled();
    await p.type(0, '4');
    await enter();
    expect(trim).toHaveBeenCalledTimes(1);
  });
  it('says how far the arrow keys move for short and long videos', async () => {
    const p = await open();
    await p.loaded(20);
    expect(p.text()).toContain('by 0.1 seconds, Shift by 1.');
    await p.loaded(60);
    expect(p.text()).toContain('by 1 second, Shift by 10.');
  });
  it('drops the result when anything changes', async () => {
    trim.mockResolvedValue(result());
    const p = await open();
    await p.type(0, '3');
    await p.click('Trim video');
    expect(p.el.querySelector('a[download]')).not.toBeNull();
    expect(p.text()).not.toContain('longer than');
    await p.type(0, '4');
    expect(p.el.querySelector('a[download]')).toBeNull();
    expect(urls.size).toBe(1);
    p.f.destroy();
    expect(urls.size).toBe(0);
  });
  it('offers the exact cut when the quick cut fails', async () => {
    trim.mockRejectedValueOnce(new ToolError('The quick cut does not work for this video.', 'quick_failed'));
    const p = await open();
    await p.type(0, '3');
    await p.click('Trim video');
    expect(p.el.querySelector('[role=alert]')!.textContent).toContain('quick cut does not work');
    expect(p.button('Use the exact cut')).toBeDefined();
  });
  it('can be cancelled and used again', async () => {
    trim.mockImplementationOnce((_f, _t, _e, o: { signal: AbortSignal }) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new ToolAbortedError()))));
    const p = await open();
    await p.type(0, '3');
    await p.click('Trim video');
    expect(p.button('Trim video')).toBeUndefined();
    await p.click('Cancel');
    expect(p.button('Trim video')!.disabled).toBe(false);
    expect(p.el.querySelector('[role=alert]')).toBeNull();
  });
  it('always cuts AVI exactly', async () => {
    trim.mockResolvedValue(result());
    const p = await open(new File(['x'], 'old.avi'));
    const box = p.el.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    expect([box.checked, box.disabled]).toEqual([true, true]);
    await p.type(0, '3');
    await p.click('Trim video');
    expect(trim.mock.calls[0][2]).toBe(true);
  });
  it('works without a picture, for sound-only playback and for errors', async () => {
    const p = await open(new File(['x'], 'phone.mov'));
    await p.loaded(20, 0);
    expect(p.el.querySelector('video')).toBeNull();
    expect(p.text()).toContain('This browser cannot show this video');
    expect(p.el.querySelectorAll('[role=slider]').length).toBe(2);
    expect(p.button('Start here')).toBeUndefined();
  });
  it('says a GIF cannot be trimmed', async () => {
    const p = await open(new File(['x'], 'a.gif', { type: 'image/gif' }));
    expect(p.text()).toContain('A GIF cannot be trimmed yet');
    expect(p.button('Trim video')).toBeUndefined();
  });
  it('has its messages in every language', () => {
    // These reach i18n.t through a variable, so keys.spec.ts cannot see them.
    const keys = [
      'Trim', 'Timeline', 'Use seconds (90) or minutes:seconds (1:30).', 'The start is after the end of the file.', 'The end must be later than the start.', 'That time is too large.',
      'The quick cut does not work for this video.', 'The exact cut cannot read this kind of video. Try it without "Exact cut".', 'There is no video in this file.',
      'This video could not be trimmed.', 'This video could not be trimmed. It may be damaged or of a kind that is not supported.', 'This video could not be trimmed. The part may be too large for this device.',
      'This part is too large to make in the browser. Choose a shorter part.', 'Could not load the video engine.',
    ];
    for (const [code, d] of Object.entries(DICTS)) if (code !== 'en') for (const k of keys) expect(d![k], `${code}: ${k}`).toBeTruthy();
  });
});
