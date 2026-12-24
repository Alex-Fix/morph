import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { dropFiles, zoneName, zoneSaid } from '../../shared/file-drop.testing';
import { SubtitlesPage } from './subtitles-page';

const SRT = '1\n00:00:01,000 --> 00:00:02,000\n<i>Hello</i>\n\n2\n00:00:03,000 --> 00:00:04,000\nWorld\n';

describe('SubtitlesPage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record: () => Promise.resolve() } }] });
  });

  async function page() {
    const f = TestBed.createComponent(SubtitlesPage);
    for (const old of document.body.querySelectorAll('[data-subtitles]')) old.remove();
    f.nativeElement.setAttribute('data-subtitles', '');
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

  it('says why a file is refused, one message at a time, and keeps the drop zone', async () => {
    const p = await page();
    await p.pick('bad.srt', 'nothing here');
    expect(p.alerts()).toEqual(['“bad.srt” was not opened. This does not look like SRT, WebVTT or ASS subtitles.']);
    await p.pick('empty.srt', '');
    expect(p.alerts()).toEqual(['“empty.srt” was not opened. That file is empty.']);
    await p.pick('big.srt', new Uint8Array(5 * 1024 * 1024 + 1));
    expect(p.alerts()).toEqual(['“big.srt” was not opened. This file is too large for this page (limit 5 MB).']);
    expect(p.el.querySelector('.zone.open')).toBeNull();
    await p.pick('a.srt', SRT);
    expect([p.alerts(), zoneName(p.el), zoneSaid(p.el)]).toEqual([[], 'a.srt', '“a.srt” opened.']);
  });

  it('keeps open subtitles and their settings when the next file is refused', async () => {
    const p = await page();
    await p.pick('a.srt', SRT);
    p.button('ASS (.ass)').click();
    for (const [name, text] of [['empty.srt', ''], ['notes.txt', 'nothing here']]) {
      expect(dropFiles(document.body, new File([text], name))).toBe(true);
      await new Promise((r) => setTimeout(r, 20));
      await p.stable();
      expect(p.alerts()).toHaveLength(1);
      expect(p.alerts()[0]).toMatch(new RegExp(`^“${name}” was not opened\\..*“a.srt” is still open\\.$`));
      expect(p.el.querySelectorAll('tbody tr')).toHaveLength(2);
      expect(p.button('ASS (.ass)').getAttribute('aria-pressed')).toBe('true');
    }
  });

  it('opens the last of two quick choices', async () => {
    const p = await page();
    const slow = new File([SRT], 'slow.srt');
    let first!: () => void;
    slow.arrayBuffer = () => new Promise((r) => { first = () => r(new TextEncoder().encode(SRT).buffer as ArrayBuffer); });
    dropFiles(document.body, slow);
    await p.pick('last.srt', SRT);
    first();
    await p.stable();
    expect(zoneName(p.el)).toBe('last.srt');
  });

  it('shrinks the drop zone for a file, keeps the same picker, and brings it back on Start over', async () => {
    const p = await page();
    const picker = p.picker();
    await p.pick('a.srt', SRT);
    expect(p.el.querySelector('.zone.open')).not.toBeNull();
    expect(p.el.querySelector('.paste')).toBeNull();
    expect(p.picker()).toBe(picker);
    expect(p.el.textContent).toContain('Tags such as <i>');
    p.button('Start over').click();
    await p.stable();
    expect(p.el.querySelector('.zone.open')).toBeNull();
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
    expect(p.el.querySelector('.zone.open')).toBeNull();
    await write('');
    area.dispatchEvent(new Event('paste', { bubbles: true }));
    await write(SRT);
    expect(zoneName(p.el)).toBe('Pasted text');
    expect(p.el.querySelector('.paste')).toBe(area);
    await write('');
    expect(p.el.querySelector('.zone.open')).toBeNull();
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
