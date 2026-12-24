import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { BgRemovePage } from './bgremove-page';
import { BGREMOVE_RUNNER } from './bgremove-runner';

const W = 100;
const H = 50;

describe('BgRemovePage brush', () => {
  let el: HTMLElement;
  let page: any; // the picture is set directly: decoding and drawing need a real browser
  let stable: () => Promise<unknown>;
  const button = (label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
  const canvas = () => el.querySelector('canvas')!;
  const click = async (label: string) => { button(label).click(); await stable(); };
  const key = async (...keys: string[]) => {
    for (const k of keys) canvas().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    await stable();
  };
  const pointer = async (type: string, id: number, x: number, y: number) => {
    canvas().dispatchEvent(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }), { pointerId: id }));
    await stable();
  };
  const said = () => el.querySelector('.stage .slot')?.textContent;
  const painted = () => Array.from((page.edit ?? []) as Int16Array).filter((v) => v !== 0).length;
  const off = (label: string) => button(label).getAttribute('aria-disabled') === 'true';

  const record = vi.fn(async (_: object) => undefined);
  beforeEach(async () => {
    record.mockClear();
    TestBed.configureTestingModule({ providers: [
      provideRouter([]),
      { provide: StatsService, useValue: { record } },
      { provide: BGREMOVE_RUNNER, useValue: { run: () => new Promise(() => undefined), dispose: () => undefined } },
    ] });
    const f = TestBed.createComponent(BgRemovePage);
    el = f.nativeElement;
    document.body.appendChild(el);
    page = f.componentInstance;
    stable = () => f.whenStable();
    page.draw = () => undefined;
    const px = new Uint8ClampedArray(W * H * 4);
    page.picture.set({ name: 'a.png', size: 1, ext: 'png', decoded: { width: W, height: H, bitmap: { close: () => undefined } }, preview: px, pw: W, ph: H, small: px });
    page.mask.set({ data: new Uint8Array(4).fill(255), size: 2 });
    await stable();
    canvas().setPointerCapture = () => undefined;
    canvas().getBoundingClientRect = () => new DOMRect(0, 0, W, H);
    await click('Erase');
    canvas().focus();
    await stable();
  });
  afterEach(() => el.remove());

  it('makes one undo step of one keyboard stroke, and says when nothing changed', async () => {
    await key(' ', 'ArrowRight', 'ArrowRight', ' ');
    expect(page.strokes()).toBe(1);
    expect(said()).toBe('Painting stopped.');
    await key(' ', ' ');
    expect(page.strokes()).toBe(1);
    expect(said()).toBe('Painting stopped. Nothing changed.');
    await click('Undo last stroke');
    expect([page.strokes(), painted(), said()]).toEqual([0, 0, 'Last stroke undone.']);
  });

  it('does not start and stop again while the key is held', async () => {
    await key(' ');
    canvas().dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true }));
    await stable();
    expect(page.kbPainting()).toBe(true);
    expect(said()).toBe('Painting started.');
  });

  it('says that painting stopped when the picture loses the focus or the brush changes', async () => {
    await key(' ');
    canvas().blur();
    await stable();
    expect([page.kbPainting(), said()]).toEqual([false, 'Painting stopped.']);
    canvas().focus();
    await key('ArrowDown', ' ');
    await click('Restore');
    expect([page.kbPainting(), said()]).toEqual([false, 'Painting stopped.']);
  });

  it('keeps the undo buttons and their focus after the last undo, and says that all strokes are undone', async () => {
    await key(' ', ' ');
    button('Undo last stroke').focus();
    await click('Undo last stroke');
    expect(off('Undo last stroke')).toBe(true);
    expect(document.activeElement).toBe(button('Undo last stroke'));
    canvas().focus();
    await key(' ', ' ');
    await click('Undo all brush strokes');
    expect([painted(), said(), off('Undo all brush strokes')]).toEqual([0, 'All brush strokes undone.', true]);
  });

  it('ignores undo and a second finger while a pointer paints', async () => {
    await pointer('pointerdown', 1, 20, 20);
    await pointer('pointerup', 1, 20, 20);
    const first = painted();
    await pointer('pointerdown', 1, 60, 20);
    const both = painted();
    await click('Undo last stroke');
    await click('Undo all brush strokes');
    await pointer('pointerdown', 2, 90, 40);
    await pointer('pointerup', 2, 90, 40);
    expect(painted()).toBe(both);
    await pointer('pointerup', 1, 60, 20);
    expect(page.strokes()).toBe(2);
    await click('Undo last stroke');
    expect(painted()).toBe(first);
    await click('Undo last stroke');
    expect(painted()).toBe(0);
  });

  it('ends a keyboard stroke before a pointer stroke, so both can be undone', async () => {
    await key(' ');
    await pointer('pointerdown', 1, 10, 10);
    await pointer('pointerup', 1, 10, 10);
    expect(page.strokes()).toBe(2);
  });

  it('keeps the focus on Download while the file is written, and moves it to the file picker after Cancel', async () => {
    button('Download PNG').focus();
    page.stage.set('saving');
    await stable();
    expect([off('Download PNG'), document.activeElement]).toEqual([true, button('Download PNG')]);
    page.stage.set('running');
    await stable();
    button('Cancel').focus();
    await click('Cancel');
    expect(document.activeElement).toBe(el.querySelector('app-file-drop input'));
  });

  it('moves the focus along with the model button', async () => {
    const to = async (status: string) => { page.model.status.set(status); await stable(); };
    await to('missing');
    const inModel = () => el.querySelector<HTMLElement>('.model button')!;
    inModel().focus();
    await to('downloading');
    expect(document.activeElement?.textContent).toBe('Cancel');
    await to('missing');
    expect(document.activeElement).toBe(inModel());
    await to('downloading');
    await to('ready');
    expect(document.activeElement).toBe(el.querySelector('app-file-drop input'));
  });

  describe('another image', () => {
    const name = () => el.querySelector('.zone .name')?.textContent;
    const alert = () => el.querySelector('app-file-drop [role=alert]')?.textContent;
    const png = (n: string) => new File(['x'], n, { type: 'image/png' });
    const next = (n: string) => ({ ...page.picture(), name: n, decoded: { width: W, height: H, bitmap: { close: vi.fn() } } });

    it('keeps the picture, its cut-out and the brush strokes when the new file is refused', async () => {
      await key(' ', ' ');
      const mask = page.mask();
      await page.load(new File(['x'], 'a.txt', { type: 'text/plain' }));
      await stable();
      expect(alert()).toBe('“a.txt” was not opened. Only PNG, JPEG and WebP images are supported. “a.png” is still open.');
      vi.stubGlobal('createImageBitmap', async () => { throw new Error('bad'); });
      await page.load(png('fake.png'));
      vi.unstubAllGlobals();
      await stable();
      expect(alert()).toContain('“fake.png” was not opened. This image is damaged');
      expect([name(), page.mask() === mask, page.strokes(), page.ready()]).toEqual(['a.png', true, 1, true]);
    });

    it('lets a run on the open picture go on until the new one is fine', async () => {
      let abort!: AbortSignal;
      page.model.bytes = async () => new ArrayBuffer(1);
      page.runner = { run: (_: unknown, o: { signal: AbortSignal }) => { abort = o.signal; return new Promise(() => undefined); }, dispose: () => undefined };
      void page.segment(page.picture());
      await stable();
      const first = abort;
      await page.load(new File([], 'empty.png', { type: 'image/png' }));
      expect([first.aborted, page.busy()]).toEqual([false, true]);
      page.read = async () => next('b.png');
      void page.load(png('b.png'));
      await stable();
      expect([first.aborted, name(), alert()]).toEqual([true, 'b.png', undefined]);
    });

    it('opens only the last of two quick choices, closes the other, and saves nothing meanwhile', async () => {
      const slow = next('slow.png');
      let answer!: (v: unknown) => void;
      page.read = () => new Promise((r) => { answer = r; });
      const one = page.load(png('slow.png'));
      await stable();
      expect(off('Download PNG')).toBe(true);
      page.read = async () => next('last.png');
      void page.load(png('last.png'));
      answer(slow);
      await one;
      await stable();
      expect(name()).toBe('last.png');
      expect(slow.decoded.bitmap.close).toHaveBeenCalled();
    });
  });

  it('Cancel also stops a file that is still opening', async () => {
    let answer!: (v: unknown) => void;
    const close = vi.fn();
    page.read = () => new Promise((r) => { answer = r; });
    page.stage.set('running');
    const opening = page.load(new File(['x'], 'b.png', { type: 'image/png' }));
    await stable();
    await click('Cancel');
    expect(page.check.running()).toBe(false);
    answer({ ...page.picture(), name: 'b.png', decoded: { width: W, height: H, bitmap: { close } } });
    await opening;
    expect([page.picture().name, page.busy()]).toEqual(['a.png', false]);
    expect(close).toHaveBeenCalled();
  });

  it('never puts a file name in the statistics', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4, height: 4, close: () => undefined }));
    const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: () => undefined, getImageData: () => ({ data: new Uint8ClampedArray(64) }) } as any);
    page.model.bytes = async () => new ArrayBuffer(1);
    const run = vi.fn(async () => ({ mask: new Uint8Array(4), size: 2 }));
    page.runner = { run, dispose: () => undefined };
    await page.load(new File(['x'], 'secret-name.png', { type: 'image/png' }));
    run.mockRejectedValueOnce(new Error('bad'));
    await page.load(new File(['x'], 'secret-two.png', { type: 'image/png' }));
    context.mockRestore();
    vi.unstubAllGlobals();
    expect(record).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenCalled();
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });

  it('moves the focus to the preview when the background is gone, unless a setting is in use', async () => {
    page.model.bytes = async () => new ArrayBuffer(1);
    page.runner = { run: async () => ({ mask: new Uint8Array(4), size: 2 }), dispose: () => undefined };
    el.querySelector<HTMLElement>('app-file-drop input')!.focus();
    await page.segment(page.picture());
    await stable();
    expect(document.activeElement).toBe(el.querySelector('section.stage'));
    page.outcome.start();
    button('Color').dispatchEvent(new Event('pointerdown', { bubbles: true }));
    button('Color').focus();
    await page.segment(page.picture());
    await stable();
    expect(document.activeElement).toBe(button('Color'));
    expect(el.querySelector('[data-result-status]')!.textContent).toBe('Preview');
  });
});
