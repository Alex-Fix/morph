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
  const pick = async (bytes: Uint8Array<ArrayBuffer>) => {
    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File([bytes], 'a.png')], configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
  };

  beforeEach(() => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: StatsService, useValue: { record: async () => undefined } }] });
  });
  afterEach(() => { el.remove(); vi.restoreAllMocks(); });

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
});
