import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { ImgeditPage } from './imgedit-page';

describe('ImgeditPage files', () => {
  let f: ReturnType<typeof TestBed.createComponent<ImgeditPage>>;
  let el: HTMLElement;
  let page: any;
  const record = vi.fn(async (_: object) => undefined);
  const bitmap = () => ({ width: 40, height: 30, close: vi.fn() });
  const decode = vi.fn();
  const png = (name: string) => new File(['x'], name, { type: 'image/png' });
  const drop = async (target: Element, ...files: File[]) => {
    target.dispatchEvent(Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files } }));
    await new Promise((r) => setTimeout(r, 10));
    await f.whenStable();
  };
  const zones = () => [...el.querySelectorAll('app-file-drop')];
  const alert = () => el.querySelector('[role=alert]')?.textContent;

  beforeEach(async () => {
    let n = 0;
    record.mockClear();
    decode.mockReset().mockImplementation(async () => bitmap());
    vi.stubGlobal('createImageBitmap', decode);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(new Proxy({}, { get: () => () => undefined, set: () => true }) as any);
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++n}`);
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record } }] });
    f = TestBed.createComponent(ImgeditPage);
    el = f.nativeElement;
    page = f.componentInstance;
    document.body.append(el);
    await f.whenStable();
  });
  afterEach(() => { el.remove(); TestBed.resetTestingModule(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('opens a dropped image and keeps it, with its edits, after a bad one', async () => {
    await drop(el, png('a.png'));
    expect(el.querySelector('.zone')!.textContent).toContain('40 × 30 px');
    page.turn(1);
    decode.mockRejectedValueOnce(new Error('bad'));
    await drop(el, png('fake.png'));
    expect(alert()).toContain('“fake.png” was not opened. This image is damaged');
    expect(alert()).toContain('“a.png” is still open.');
    expect([el.querySelector('.zone .name')!.textContent, page.t().turns]).toEqual(['a.png', 1]);
    await drop(el, png('b.png'));
    expect([alert(), el.querySelector('.zone .name')!.textContent, page.t().turns]).toEqual([undefined, 'b.png', 0]);
  });

  it('never puts a file name in the statistics', async () => {
    await drop(el, png('secret-name.png'));
    expect(record).toHaveBeenCalledOnce();
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });

  it('closes the picture of an older choice', async () => {
    let first!: (v: unknown) => void;
    decode.mockReturnValueOnce(new Promise((r) => { first = r; }));
    await drop(el, png('slow.png'));
    await drop(el, png('last.png'));
    const late = bitmap();
    first(late);
    await drop(el);
    expect(el.querySelector('.zone .name')!.textContent).toBe('last.png');
    expect(late.close).toHaveBeenCalled();
  });

  it('compares only images that open, each in its own zone', async () => {
    page.setMode('compare');
    await f.whenStable();
    await drop(zones()[0], png('one.png'));
    decode.mockRejectedValueOnce(new Error('bad'));
    await drop(zones()[1], png('fake.png'));
    expect(zones()[1].textContent).toContain('“fake.png” was not opened.');
    expect(el.querySelector('.cmp')).toBeNull();
    await drop(zones()[1], png('two.png'));
    expect(el.querySelectorAll('.cmp img')).toHaveLength(2);
    decode.mockRejectedValueOnce(new Error('bad'));
    await drop(zones()[0], png('fake.png'));
    expect(zones()[0].querySelector('.name')!.textContent).toBe('one.png');
    expect(el.querySelectorAll('.cmp img')).toHaveLength(2);
    await drop(el.querySelector('h1')!, png('three.png'));
    expect(zones().map((z) => z.querySelector('.name')!.textContent)).toEqual(['one.png', 'two.png']);
  });

  describe('two pictures at once', () => {
    /** The first picture is still being checked. */
    const slow = async () => {
      let done!: (v: unknown) => void;
      decode.mockReturnValueOnce(new Promise((r) => { done = r; }));
      page.setMode('compare');
      await f.whenStable();
      const all: Promise<void> = page.compareAll([png('one.png'), png('two.png')]);
      await vi.waitFor(() => expect(decode).toHaveBeenCalledOnce());
      return { done: () => done(bitmap()), all };
    };

    it('opens both', async () => {
      const s = await slow();
      s.done();
      await s.all;
      await f.whenStable();
      expect(zones().map((z) => z.querySelector('.name')!.textContent)).toEqual(['one.png', 'two.png']);
    });

    it('stops when the page is left', async () => {
      const s = await slow();
      f.destroy();
      s.done();
      await s.all;
      expect(decode).toHaveBeenCalledOnce();
      expect(URL.createObjectURL).not.toHaveBeenCalled();
    });

    it('keeps the picture the person put in the second zone meanwhile', async () => {
      const s = await slow();
      await drop(zones()[1], png('mine.png'));
      s.done();
      await s.all;
      await f.whenStable();
      expect(zones().map((z) => z.querySelector('.name')!.textContent)).toEqual(['one.png', 'mine.png']);
    });
  });
});
