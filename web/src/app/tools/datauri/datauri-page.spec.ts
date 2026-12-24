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

  const record = vi.fn(async (_: object) => undefined);
  beforeEach(() => {
    record.mockClear();
    shows = true;
    vi.stubGlobal('Image', FakeImage);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: StatsService, useValue: { record } }] });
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

  it('never puts a file name in the statistics', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => undefined } });
    await open();
    await pick(new Uint8Array([1, 2, 3]), 'secret-notes.txt');
    await pick(PNG, 'secret-name.png');
    await (f.componentInstance as any).copy();
    expect(record).toHaveBeenCalled();
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });

  const dropped = async (...files: File[]) => {
    document.body.dispatchEvent(Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files } }));
    await settle();
  };

  it('opens the image when another file is dropped with it', async () => {
    await open();
    await dropped(new File(['hello'], 'n.txt', { type: 'text/plain' }), new File([PNG], 'a.png', { type: 'image/png' }));
    expect([el.querySelector('[role=alert]'), el.querySelector('.zone .name')?.textContent]).toEqual([null, 'a.png']);
  });

  it('stays in the other mode for a bad file, says why there, and switches for a good one', async () => {
    await open();
    const mode = () => el.querySelector('header [aria-pressed=true]')?.textContent;
    (f.componentInstance as any).setMode('decode');
    await settle();
    await dropped(new File(['hello'], 'n.txt', { type: 'text/plain' }));
    expect(mode()).toBe('Data URI to image');
    const alerts = [...el.querySelectorAll('[role=alert]')];
    expect(alerts.map((a) => a.textContent)).toEqual(['“n.txt” was not opened. This does not look like an image that browsers can show.']);
    expect(alerts[0].closest('[hidden]')).toBeNull();
    await dropped(new File([PNG], 'a.png', { type: 'image/png' }));
    expect([mode(), el.querySelector('[role=alert]')]).toEqual(['Image to data URI', null]);
  });

  it('shows the drop zone in the other mode while a file is over the page', async () => {
    await open();
    (f.componentInstance as any).setMode('decode');
    await settle();
    const zone = el.querySelector<HTMLElement>('app-file-drop')!;
    expect(zone.hidden).toBe(true);
    document.body.dispatchEvent(Object.assign(new Event('dragover', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files: [] } }));
    await settle();
    expect([zone.hidden, !!zone.querySelector('.over')]).toEqual([false, true]);
    await dropped(new File(['hello'], 'n.txt'));
    expect(zone.hidden).toBe(true);
    expect(el.querySelector('[role=alert]')).not.toBeNull();
    (f.componentInstance as any).setInput('data:image/png;base64,iVBORw0KGgo=');
    await settle();
    expect(el.textContent).not.toContain('was not opened');
  });
});
