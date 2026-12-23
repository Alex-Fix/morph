import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { SubtitlesPage } from './subtitles-page';

const SRT = '1\n00:00:01,000 --> 00:00:02,000\n<i>Hello</i>\n\n2\n00:00:03,000 --> 00:00:04,000\nWorld\n';

describe('SubtitlesPage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record: () => Promise.resolve() } }] });
  });

  async function page() {
    const f = TestBed.createComponent(SubtitlesPage);
    document.body.appendChild(f.nativeElement);
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const picker = () => el.querySelector<HTMLInputElement>('input[type=file]')!;
    return {
      el, picker,
      alerts: () => [...el.querySelectorAll('[role=alert]')].map((a) => a.textContent?.trim()),
      button: (label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!,
      stable: () => f.whenStable(),
      pick: async (name: string, content: string | Uint8Array<ArrayBuffer>) => {
        Object.defineProperty(picker(), 'files', { configurable: true, value: [new File([content], name)] });
        picker().dispatchEvent(new Event('change'));
        await new Promise((r) => setTimeout(r, 20));
        await f.whenStable();
      },
    };
  }

  it('shows one error when a file is refused after an unreadable one', async () => {
    const p = await page();
    await p.pick('bad.srt', 'nothing here');
    expect(p.alerts()).toEqual(['This does not look like SRT, WebVTT or ASS subtitles.']);
    await p.pick('empty.srt', '');
    expect(p.alerts()).toEqual(['This file is empty.']);
    expect(p.el.textContent).not.toContain('bad.srt');
    await p.pick('big.srt', new Uint8Array(5 * 1024 * 1024 + 1));
    expect(p.alerts()).toEqual(['This file is too large for this page (limit 5 MB).']);
  });

  it('keeps open subtitles when the next file is refused', async () => {
    const p = await page();
    await p.pick('a.srt', SRT);
    await p.pick('empty.srt', '');
    expect(p.alerts()).toEqual(['This file is empty.']);
    expect(p.el.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('shrinks the drop zone for a file, keeps the same picker, and brings it back on Start over', async () => {
    const p = await page();
    const picker = p.picker();
    await p.pick('a.srt', SRT);
    expect(p.el.querySelector('.drop')).toBeNull();
    expect(p.el.querySelector('.paste')).toBeNull();
    expect(p.picker()).toBe(picker);
    expect(p.el.textContent).toContain('Tags such as <i>');
    p.button('Start over').click();
    await p.stable();
    expect(p.el.querySelector('.drop')).not.toBeNull();
    expect(p.el.querySelector('.paste')).not.toBeNull();
    expect(document.activeElement).toBe(picker);
  });

  it('closes the editor with Escape, keeps the text and goes back to the Edit button', async () => {
    const p = await page();
    await p.pick('a.srt', SRT);
    p.button('Edit').click();
    await p.stable();
    const area = p.el.querySelector<HTMLTextAreaElement>('.cell-edit')!;
    area.value = 'Changed';
    area.dispatchEvent(new Event('input'));
    area.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await p.stable();
    expect(p.el.querySelector('.cell-edit')).toBeNull();
    expect(p.el.querySelector('tbody .wrap')?.textContent).toBe('Changed');
    expect(document.activeElement).toBe(p.button('Edit'));
  });

  it('closes the editor with Escape from its buttons too', async () => {
    const p = await page();
    await p.pick('a.srt', SRT);
    for (const label of ['Done', 'Undo edit']) {
      p.button('Edit').click();
      await p.stable();
      p.button(label).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await p.stable();
      expect(p.el.querySelector('.cell-edit'), label).toBeNull();
    }
  });

  it('shrinks the drop zone for pasted text but not while typing', async () => {
    const p = await page();
    const area = p.el.querySelector<HTMLTextAreaElement>('.paste')!;
    const write = async (v: string) => { area.value = v; area.dispatchEvent(new Event('input')); await p.stable(); };
    await write(SRT);
    expect(p.el.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(p.el.querySelector('.drop')).not.toBeNull();
    await write('');
    area.dispatchEvent(new Event('paste', { bubbles: true }));
    await write(SRT);
    expect(p.el.querySelector('.drop')).toBeNull();
    expect(p.el.querySelector('.source.card')).toBeNull();
    expect(p.el.querySelector('.paste')).toBe(area);
    await write('');
    expect(p.el.querySelector('.drop')).not.toBeNull();
  });

  it('clears an old file error when the encoding changes', async () => {
    const p = await page();
    await p.pick('a.srt', SRT);
    await p.pick('empty.srt', '');
    const select = p.el.querySelector('select')!;
    select.value = 'windows-1252';
    select.dispatchEvent(new Event('change'));
    await p.stable();
    expect(p.alerts()).toEqual([]);
  });
});
