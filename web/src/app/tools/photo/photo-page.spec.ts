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
  const choose = async (f: File) => { await page.add([f]); await stable(); };

  const record = vi.fn(async (_: object) => undefined);
  beforeEach(async () => {
    record.mockClear();
    let n = 0;
    URL.createObjectURL = vi.fn(() => `blob:${++n}`);
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record } }] });
    const f = TestBed.createComponent(PhotoPage);
    el = f.nativeElement;
    page = f.componentInstance;
    stable = () => f.whenStable();
    page.setMode('ocr');
    await stable();
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

  it('shrinks the drop zone and shows a small picture once an image is chosen', async () => {
    expect(el.querySelector('.zone.open')).toBeNull();
    await choose(png('a.png'));
    expect(el.querySelector('.zone.open')).not.toBeNull();
    expect(el.querySelector('.zone .big')).toBeNull();
    expect(el.querySelector('img.thumb')?.getAttribute('src')).toBe('blob:1');
    expect(read()?.disabled).toBe(false);
    await choose(png('b.png'));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:1');
    page.remove(0);
    await stable();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:2');
    expect(el.querySelector('.zone.open')).toBeNull();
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
    expect(el.querySelector('.zone .name')?.textContent).toBe('good.png');
    expect(read()?.disabled).toBe(false);
  });

  it('uses the image chosen last when two are tried out at once', async () => {
    let first!: (v: unknown) => void;
    (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(new Promise((r) => { first = r; }));
    const slow = page.add([png('slow.png')]);
    await page.add([png('last.png')]);
    first(bitmap);
    await slow;
    await stable();
    expect(el.querySelector('.zone .name')?.textContent).toBe('last.png');
    expect(page.check.running()).toBe(false);
  });

  describe('while an image is still being tried out', () => {
    let answer!: { ok: (v: unknown) => void; fail: (e: unknown) => void };
    let check: Promise<void>;
    const name = () => el.querySelector('.zone .name')?.textContent;
    beforeEach(async () => {
      await choose(png('old.png'));
      (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(new Promise((ok, fail) => { answer = { ok, fail }; }));
      check = page.add([png('new.png')]);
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
      expect(page.check.running()).toBe(false);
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
      expect(page.check.running()).toBe(false);
    });

    it('a newer choice cancels it, also when that one is refused', async () => {
      await page.add([new File(['x'], 'a.txt', { type: 'text/plain' })]);
      await stable();
      answer.ok(bitmap);
      await check;
      await stable();
      expect(el.querySelector('[role=alert]')?.textContent).toBe('“a.txt” was not opened. Only PNG, JPEG and WebP images are supported. “old.png” is still open.');
      expect(name()).toBe('old.png');
      expect(read()?.disabled).toBe(false);
    });
  });

  it('moves the focus to the resized image, and only announces it when the person went on', async () => {
    document.body.append(el);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => undefined, drawImage: () => undefined } as any);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob(['y'], { type })));
    page.setMode('resize');
    await page.add([png('a.png')]);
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

  it('refuses a damaged image in every tab, not only when the main button is pressed', async () => {
    const decode = createImageBitmap as unknown as ReturnType<typeof vi.fn>;
    for (const mode of ['resize', 'strip', 'pdf']) {
      page.setMode(mode);
      decode.mockRejectedValueOnce(new Error('bad'));
      await choose(png('fake.png'));
      expect(el.querySelector('[role=alert]')?.textContent, mode).toContain('“fake.png” was not opened. This image is damaged');
      expect(page.files(), mode).toEqual([]);
    }
  });

  it('adds the good images to a PDF and lists the others, three at most', async () => {
    page.setMode('pdf');
    const bad = (n: number) => new File(['x'], `${n}.txt`, { type: 'text/plain' });
    await page.add([png('a.png'), bad(1), bad(2), png('b.png'), bad(3), bad(4), bad(5)]);
    await stable();
    expect([...el.querySelectorAll('.files .name')].map((n) => n.textContent)).toEqual(['a.png', 'b.png']);
    const lines = el.querySelector('[role=alert]')!.textContent!.split('\n');
    expect(lines).toHaveLength(4);
    expect(lines[0]).toBe('“1.txt” was not opened. Choose an image file.');
    expect(lines[3]).toBe('and 2 more');
  });

  it('keeps both batches when more images are chosen for a PDF while the first are tried out', async () => {
    page.setMode('pdf');
    let first!: (v: unknown) => void;
    (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(new Promise((r) => { first = r; }));
    const slow = page.add([png('a.png'), png('b.png')]);
    await page.add([png('c.png')]);
    first(bitmap);
    await slow;
    expect(page.files().map((f: File) => f.name)).toEqual(['a.png', 'b.png', 'c.png']);
  });

  it('keeps the images that are still opening when a listed one is removed, and gives its place to them', async () => {
    page.setMode('pdf');
    await page.add(Array.from({ length: 49 }, (_, i) => png(`${i}.png`)));
    let first!: (v: unknown) => void;
    (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mockReturnValueOnce(new Promise((r) => { first = r; }));
    const opening = page.add([png('x.png'), png('y.png'), png('z.png')]);
    page.remove(0);
    first(bitmap);
    await opening;
    expect(page.files()).toHaveLength(50);
    expect(page.files().slice(-2).map((f: File) => f.name)).toEqual(['x.png', 'y.png']);
    expect(page.note()).toBe('Only the first 50 images are used.');
  });

  it('takes the message about the open image away with that image', async () => {
    await choose(png('a.png'));
    await choose(new File(['x'], 'a.txt', { type: 'text/plain' }));
    page.remove(0);
    await stable();
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  it('never puts a file name in the statistics', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => undefined, drawImage: () => undefined } as any);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob(['y'], { type })));
    for (const mode of ['resize', 'strip']) {
      page.setMode(mode);
      await page.add([png('secret-name.png')]);
      await page.run();
    }
    vi.restoreAllMocks();
    expect(record).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenCalled();
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });

  it('moves the focus to the file button when Remove takes its own button away', async () => {
    document.body.append(el);
    const removes = () => [...el.querySelectorAll('button')].filter((b) => b.textContent?.trim() === 'Remove');
    const press = async (b: HTMLButtonElement) => { b.focus(); b.click(); await stable(); };
    const picker = () => el.querySelector('app-file-drop input');
    await choose(png('a.png'));
    await press(removes()[0]);
    expect(document.activeElement).toBe(picker());
    page.setMode('pdf');
    await page.add([png('a.png'), png('b.png'), png('c.png')]);
    await stable();
    await press(removes()[0]);
    expect(document.activeElement).toBe(removes()[0]); // the next image moved up to it
    await press(removes()[1]);
    expect(document.activeElement).toBe(picker());
    el.remove();
  });
});
