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
  const pick = async () => {
    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.png', { type: 'image/png' })], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const settle = async () => { await new Promise((r) => setTimeout(r, 10)); await f.whenStable(); };

  beforeEach(async () => {
    run.mockReset().mockResolvedValue({ blob: new Blob(['y']), width: 4, height: 3 });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: IMAGE_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record: async () => undefined } }] });
    f = TestBed.createComponent(ImagePage);
    el = f.nativeElement;
    document.body.append(el);
    await f.whenStable();
  });
  afterEach(() => { el.remove(); vi.restoreAllMocks(); });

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
});
