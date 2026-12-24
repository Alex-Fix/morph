import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { BatchPage } from './batch-page';

describe('BatchPage result', () => {
  let el: HTMLElement;
  let page: any;
  let stable: () => Promise<unknown>;

  const record = vi.fn(async (_: object) => undefined);
  beforeEach(async () => {
    record.mockClear();
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 4, height: 3, close: () => undefined })));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillRect: () => undefined, drawImage: () => undefined } as any);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type) => done(new Blob(['y'], { type })));
    TestBed.configureTestingModule({ providers: [{ provide: StatsService, useValue: { record } }] });
    const f = TestBed.createComponent(BatchPage);
    el = f.nativeElement;
    page = f.componentInstance;
    stable = () => f.whenStable();
    document.body.append(el);
    page.add([new File(['x'], 'a.png', { type: 'image/png' }), new File(['x'], 'b.png', { type: 'image/png' })]);
    await stable();
  });
  afterEach(() => { el.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('moves the focus to the ZIP and describes it', async () => {
    await page.run();
    await stable();
    const area = el.querySelector('[data-result-area]')!;
    expect(area.querySelector('a[download]')).not.toBeNull();
    expect(document.activeElement).toBe(area);
    expect(el.querySelector(`#${area.getAttribute('aria-describedby')}`)!.textContent).toContain('2 images');
  });

  it('says why there is no result, and moves no focus', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('bad'); }));
    await page.run();
    await stable();
    expect(el.querySelector('[data-result-error]')!.textContent).toContain('None of the images');
    expect(document.activeElement).toBe(document.body);
  });

  it('adds the good files, names the bad ones, and keeps the ZIP when nothing was added', async () => {
    await page.run();
    await stable();
    page.add([new File(['x'], 'a.txt', { type: 'text/plain' }), new File([], 'empty.png', { type: 'image/png' })]);
    await stable();
    expect(el.querySelector('[role=alert]')!.textContent!.split('\n')).toEqual(['“a.txt” was not opened. Choose an image file.', '“empty.png” was not opened. That file is empty.']);
    expect(el.querySelector('a[download]')).not.toBeNull();
    page.add([new File(['x'], 'c.png', { type: 'image/png' }), new File(['x'], 'b.txt', { type: 'text/plain' })]);
    await stable();
    expect(el.querySelector('.zone .name')!.textContent).toBe('3 images');
    expect(el.querySelector('[role=alert]')!.textContent).toBe('“b.txt” was not opened. Choose an image file.');
    expect(el.querySelector('a[download]')).toBeNull();
  });

  it('never puts a file name in the statistics', async () => {
    page.add([new File(['x'], 'secret-name.png', { type: 'image/png' }), new File(['x'], 'secret-notes.txt')]);
    await page.run();
    expect(record).toHaveBeenCalled();
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });
});
