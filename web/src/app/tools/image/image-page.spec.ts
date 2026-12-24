import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { ImagePage } from './image-page';
import { IMAGE_RUNNER } from './image-runner';

describe('ImagePage', () => {
  const run = vi.fn();
  let f: ReturnType<typeof TestBed.createComponent<ImagePage>>;
  let el: HTMLElement;
  const png = (name: string) => new File(['x'], name, { type: 'image/png' });
  const pick = async (file = png('a.png')) => {
    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const settle = async () => { await new Promise((r) => setTimeout(r, 10)); await f.whenStable(); };

  const record = vi.fn(async (_: object) => undefined);
  beforeEach(async () => {
    record.mockClear();
    run.mockReset().mockResolvedValue({ blob: new Blob(['y']), width: 4, height: 3 });
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ close: () => undefined })));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: IMAGE_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record } }] });
    f = TestBed.createComponent(ImagePage);
    el = f.nativeElement;
    document.body.append(el);
    await f.whenStable();
  });
  afterEach(() => { el.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('moves the focus to the result of a chosen image, and leaves it on a setting that converts again', async () => {
    await pick();
    const area = el.querySelector<HTMLElement>('[data-result-area]')!;
    expect(area.querySelector('a[download]')).not.toBeNull();
    expect(document.activeElement).toBe(area);
    const other = [...el.querySelectorAll<HTMLButtonElement>('[role=radio][aria-checked=false]')].at(-1)!;
    other.focus();
    other.click();
    await settle();
    expect(run).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(other);
  });

  it('shows no result and moves no focus after a failure', async () => {
    run.mockRejectedValue(new ToolError('Broken.'));
    await pick();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Broken.');
    expect([el.querySelector('[data-result-area]'), document.activeElement]).toEqual([null, document.body]);
  });

  const alert = () => el.querySelector('[role=alert]')?.textContent;
  const name = () => el.querySelector('.zone .name')?.textContent;
  const decode = () => createImageBitmap as unknown as ReturnType<typeof vi.fn>;

  it('refuses a bad file first, and opens a good one after it', async () => {
    decode().mockRejectedValueOnce(new Error('bad'));
    await pick(png('fake.png'));
    expect(alert()).toBe('“fake.png” was not opened. This image is damaged, or it is not really a PNG, JPEG or WebP image. Try another file.');
    expect(el.querySelector('.previews')).toBeNull();
    await pick();
    expect([alert(), name()]).toEqual([undefined, 'a.png']);
  });

  it('keeps the image, its result and the settings after a bad file', async () => {
    await pick();
    [...el.querySelectorAll<HTMLButtonElement>('[role=radio]')].find((b) => b.textContent === 'JPEG')!.click();
    await settle();
    run.mockClear();
    for (const bad of [new File(['x'], 'a.txt', { type: 'text/plain' }), new File([], 'empty.png', { type: 'image/png' })]) {
      await pick(bad);
      expect(alert()).toMatch(new RegExp(`^“${bad.name}” was not opened\\..*“a.png” is still open\\.$`));
      expect(name()).toBe('a.png');
      expect(el.querySelector('a[download]')?.getAttribute('download')).toBe('a.jpg');
    }
    expect(run).not.toHaveBeenCalled();
  });

  it('opens the last of two quick choices', async () => {
    let first!: (v: unknown) => void;
    decode().mockReturnValueOnce(new Promise((r) => { first = r; }));
    await pick(png('slow.png'));
    expect(el.querySelector('app-file-drop [role=status]')?.textContent).toBe('Opening…');
    await pick(png('last.png'));
    first({ close: () => undefined });
    await settle();
    expect(name()).toBe('last.png');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('never puts a file name in the statistics', async () => {
    await pick(png('secret-name.png'));
    await pick(new File(['x'], 'secret-notes.txt'));
    run.mockRejectedValueOnce(new ToolError('Broken.'));
    await pick(png('secret-two.png'));
    expect(record).toHaveBeenCalledTimes(2);
    expect(record).toHaveBeenCalled();
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });

  it('stays at the line about left-out files instead of moving to the result', async () => {
    const scrolled: Element[] = [];
    const proto = Element.prototype as { scrollIntoView?: unknown };
    const old = proto.scrollIntoView;
    proto.scrollIntoView = function (this: Element) { scrolled.push(this); };
    try {
      document.body.dispatchEvent(Object.assign(new Event('drop', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files: [png('a.png'), png('b.png')] } }));
      await settle();
    } finally { proto.scrollIntoView = old; }
    expect(scrolled).toEqual([el.querySelector('app-file-drop .extra')]);
    expect(el.querySelector('[data-result-area]')).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
    expect(el.querySelector('[data-result-status]')!.textContent).toContain('Result');
  });
});
