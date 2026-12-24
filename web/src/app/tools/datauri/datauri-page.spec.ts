import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../../core/files/file-handoff';
import { StatsService } from '../../core/stats/stats.service';
import { DatauriPage } from './datauri-page';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

describe('DatauriPage', () => {
  let f: ReturnType<typeof TestBed.createComponent<DatauriPage>>;
  let el: HTMLElement;
  const settle = async () => { await new Promise((r) => setTimeout(r, 20)); await f.whenStable(); };
  const open = async () => {
    f = TestBed.createComponent(DatauriPage);
    el = f.nativeElement;
    document.body.append(el);
    await settle();
  };
  let shows: boolean;
  /** Stands in for the browser's own picture loading, which the test page does not have. */
  class FakeImage {
    onload?: () => void;
    onerror?: () => void;
    naturalWidth = 4;
    naturalHeight = 3;
    set src(_: string) { setTimeout(() => (shows ? this.onload : this.onerror)?.()); }
  }
  const pick = async (bytes: Uint8Array<ArrayBuffer>, name = 'a.png') => {
    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File([bytes], name)], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
  };

  beforeEach(() => {
    shows = true;
    vi.stubGlobal('Image', FakeImage);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: StatsService, useValue: { record: async () => undefined } }] });
  });
  afterEach(() => { el.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('moves the focus to the text of a chosen image, and leaves it on a setting', async () => {
    await open();
    await pick(PNG);
    expect(document.activeElement).toBe(el.querySelector('[data-result-area]'));
    const css = [...el.querySelectorAll('button')].find((b) => b.textContent === 'CSS background')!;
    css.focus();
    css.click();
    await settle();
    expect(document.activeElement).toBe(css);
  });

  it('leaves the focus alone for an image that came with the page', async () => {
    TestBed.overrideProvider(FileHandoff, { useValue: { take: () => [new File([PNG], 'a.png')] } });
    await open();
    expect(el.querySelector('[data-result-area]')).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('shows no result for a file that is not an image', async () => {
    await open();
    await pick(new Uint8Array([1, 2, 3]));
    expect(el.querySelector('[role=alert]')).not.toBeNull();
    expect(el.querySelector('[data-result-area]')).toBeNull();
  });

  it('keeps the image and its text after a file that is no image, a damaged one and one over 5 MB', async () => {
    await open();
    await pick(PNG);
    const text = el.querySelector('textarea')!.value;
    const refused = async (bytes: Uint8Array<ArrayBuffer>, reason: string) => {
      await pick(bytes, 'bad.png');
      const said = el.querySelector('[role=alert]')?.textContent;
      expect(said).toContain('“bad.png” was not opened. ' + reason);
      expect(said).toContain('“a.png” is still open.');
      expect(el.querySelector('textarea')!.value).toBe(text);
    };
    await refused(new Uint8Array([1, 2, 3]), 'This does not look like an image');
    await refused(new Uint8Array(5 * 1024 * 1024 + 1), 'This image is larger than 5 MB.');
    shows = false;
    await refused(PNG, 'This image is damaged');
    shows = true;
    await pick(PNG, 'good.png');
    expect([el.querySelector('[role=alert]'), el.querySelector('.zone .name')?.textContent]).toEqual([null, 'good.png']);
  });
});
