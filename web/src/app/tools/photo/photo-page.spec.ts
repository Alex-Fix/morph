import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { PhotoPage } from './photo-page';

describe('PhotoPage, text from an image', () => {
  let el: HTMLElement;
  let page: any;
  let stable: () => Promise<unknown>;
  const bitmap = { width: 10, height: 10, close: vi.fn() };
  const png = (name: string) => new File(['x'], name, { type: 'image/png' });
  const read = () => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Read text');
  const choose = async (f: File) => { await page.addForOcr([f]); await stable(); };

  beforeEach(async () => {
    let n = 0;
    URL.createObjectURL = vi.fn(() => `blob:${++n}`);
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record: () => Promise.resolve() } }] });
    const f = TestBed.createComponent(PhotoPage);
    el = f.nativeElement;
    page = f.componentInstance;
    stable = () => f.whenStable();
    page.setMode('ocr');
    await stable();
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

  it('shrinks the drop zone and shows a small picture once an image is chosen', async () => {
    expect(el.querySelector('.drop.compact')).toBeNull();
    await choose(png('a.png'));
    expect(el.querySelector('.drop.compact')).not.toBeNull();
    expect(el.querySelector('.drop .big')).toBeNull();
    expect(el.querySelector('img.thumb')?.getAttribute('src')).toBe('blob:1');
    expect(read()?.disabled).toBe(false);
    await choose(png('b.png'));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1');
    page.remove(0);
    await stable();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:2');
    expect(el.querySelector('.drop.compact')).toBeNull();
  });

  it('refuses a damaged image and keeps the good one', async () => {
    (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('bad'));
    await choose(png('fake.png'));
    expect(el.querySelector('[role=alert]')?.textContent).toContain('“fake.png” was not opened. This image is damaged');
    expect(el.textContent).not.toContain('is still open');
    expect(read()).toBeUndefined();
    await choose(png('good.png'));
    expect(el.querySelector('[role=alert]')).toBeNull();
    (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('bad'));
    await choose(png('fake.png'));
    expect(el.querySelector('[role=alert]')?.textContent).toContain('“good.png” is still open.');
    expect(el.querySelector('.files .name')?.textContent).toBe('good.png');
    expect(read()?.disabled).toBe(false);
  });

  it('uses the image chosen last when two are tried out at once', async () => {
    let first!: (v: unknown) => void;
    (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(new Promise((r) => { first = r; }));
    const slow = page.addForOcr([png('slow.png')]);
    await page.addForOcr([png('last.png')]);
    first(bitmap);
    await slow;
    await stable();
    expect(el.querySelector('.files .name')?.textContent).toBe('last.png');
    expect(page.checking()).toBe(false);
  });

  describe('while an image is still being tried out', () => {
    let answer!: { ok: (v: unknown) => void; fail: (e: unknown) => void };
    let check: Promise<void>;
    const name = () => el.querySelector('.files .name')?.textContent;
    beforeEach(async () => {
      await choose(png('old.png'));
      (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(new Promise((ok, fail) => { answer = { ok, fail }; }));
      check = page.addForOcr([png('new.png')]);
      await stable();
      expect(read()?.disabled).toBe(true);
    });

    it('a tab switch takes the image along, and the late answer changes nothing', async () => {
      page.setMode('resize');
      await stable();
      expect(name()).toBe('new.png');
      page.add([png('newest.png')]);
      answer.ok(bitmap);
      await check;
      await stable();
      expect(name()).toBe('newest.png');
      expect(page.checking()).toBe(false);
    });

    it('a late failure after a tab switch shows no error on the other tab', async () => {
      page.setMode('strip');
      answer.fail(new Error('bad'));
      await check;
      await stable();
      expect(el.querySelector('[role=alert]')).toBeNull();
    });

    it('Remove drops it too', async () => {
      page.remove(0);
      answer.ok(bitmap);
      await check;
      await stable();
      expect(page.files()).toEqual([]);
      expect(page.checking()).toBe(false);
    });

    it('a file of the wrong type does not cancel it', async () => {
      await page.addForOcr([new File(['x'], 'a.txt', { type: 'text/plain' })]);
      await stable();
      expect(el.querySelector('[role=alert]')?.textContent).toContain('“a.txt” was not opened. Only PNG');
      answer.ok(bitmap);
      await check;
      await stable();
      expect(name()).toBe('new.png');
    });
  });

  it('moves the focus to the resized image, and only announces it when the person went on', async () => {
    document.body.append(el);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => undefined, drawImage: () => undefined } as any);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob(['y'], { type })));
    page.setMode('resize');
    page.add([png('a.png')]);
    await stable();
    const area = () => el.querySelector<HTMLElement>('[data-result-area]')!;
    await page.run();
    await stable();
    expect(document.activeElement).toBe(area());
    expect(el.querySelector('[data-result-status]')!.textContent).toBe('');
    area().blur();
    const job = page.run();
    el.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: '5', bubbles: true }));
    await job;
    await stable();
    expect(document.activeElement).toBe(document.body);
    expect(el.querySelector('[data-result-status]')!.textContent).toBe(`Result: ${el.querySelector('#photo-result')!.textContent}`);
    el.remove();
    vi.restoreAllMocks();
  });

  it('brings the message about a bad file into view', async () => {
    const proto = Element.prototype as { scrollIntoView?: unknown };
    const old = proto.scrollIntoView;
    const seen: (string | null)[] = [];
    proto.scrollIntoView = function (this: Element) { seen.push(this.getAttribute('role')); };
    try {
      await choose(new File(['x'], 'a.txt', { type: 'text/plain' }));
      (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('bad'));
      await choose(png('fake.png'));
    } finally { proto.scrollIntoView = old; }
    expect(seen).toEqual(['alert', 'alert']);
  });

  it('fits the text box to the text and says what to do about wrong letters', async () => {
    page.ocrText.set('one\ntwo');
    await stable();
    expect(el.querySelector('textarea')?.rows).toBe(4);
    expect(el.textContent).toContain('Wrong letters? Check the language above');
  });
});
