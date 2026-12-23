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
    expect(el.querySelector('[role=alert]')?.textContent).toContain('This browser cannot read that image');
    expect(read()).toBeUndefined();
    await choose(png('good.png'));
    expect(el.querySelector('[role=alert]')).toBeNull();
    (createImageBitmap as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('bad'));
    await choose(png('fake.png'));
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

  it('fits the text box to the text and says what to do about wrong letters', async () => {
    page.ocrText.set('one\ntwo');
    await stable();
    expect(el.querySelector('textarea')?.rows).toBe(4);
    expect(el.textContent).toContain('Wrong letters? Check the language above');
  });
});
