import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { dropFiles, pickFiles, zoneError, zoneName, zoneSaid } from '../../shared/file-drop.testing';
import { ArchivePage } from './archive-page';
import { ARCHIVE_RUNNER } from './archive-runner';

describe('ArchivePage', () => {
  it('keeps the open archive on screen when the next file is not an archive', async () => {
    const run = vi.fn();
    TestBed.configureTestingModule({ providers: [
      provideRouter([]),
      { provide: StatsService, useValue: { record: () => Promise.resolve() } },
      { provide: ARCHIVE_RUNNER, useValue: { run } },
    ] });
    const f = TestBed.createComponent(ArchivePage);
    const el: HTMLElement = f.nativeElement;
    const page = f.componentInstance as any;
    run.mockResolvedValueOnce({ op: 'list', listing: { kind: 'zip', totalSize: 1, entries: [{ id: 0, path: 'a.txt', type: 'file', size: 1 }] } });
    page.onArchive([new File(['x'], 'good.zip')]);
    await f.whenStable();
    expect(el.textContent).toContain('a.txt');
    run.mockRejectedValueOnce(new ToolError('This file is not a ZIP, TAR, TAR.GZ or GZ archive.')).mockResolvedValue({ op: 'released' });
    page.onArchive([new File(['x'], 'bad.txt')]);
    await f.whenStable();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('“bad.txt” was not opened. This file is not a ZIP');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('“good.zip” is still open.');
    expect(zoneName(el)).toBe('good.zip');
    expect(el.textContent).toContain('a.txt');
  });

  it('moves the focus to the new archive', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const run = vi.fn(async () => ({ op: 'archive', blob: new Blob(['abc']), files: 1, skipped: 0 }));
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record: () => Promise.resolve() } }, { provide: ARCHIVE_RUNNER, useValue: { run } }] });
    const f = TestBed.createComponent(ArchivePage);
    const el: HTMLElement = f.nativeElement;
    const page = f.componentInstance as any;
    document.body.append(el);
    page.mode.set('create');
    page.addFiles([new File(['x'], 'a.txt')]);
    await f.whenStable();
    await page.create();
    await f.whenStable();
    const area = el.querySelector('[data-result-area]')!;
    expect(area.querySelector('a[download]')).not.toBeNull();
    expect(document.activeElement).toBe(area);
    expect(el.querySelector(`#${area.getAttribute('aria-describedby')}`)!.textContent).toContain('archive.zip');
    el.remove();
  });

  describe('files', () => {
    const run = vi.fn();
    const record = vi.fn(async (_: object) => undefined);
    const zip = (name: string) => new File(['x'], name);
    const listing = (path: string) => ({ op: 'list', listing: { kind: 'zip', totalSize: 1, entries: [{ id: 0, path, type: 'file', size: 1 }] } });
    /** Answers like the worker: never, until it is stopped. */
    const hang = (_: unknown, o: RunOptions) => new Promise((_ok, no) => o.signal!.addEventListener('abort', () => no(new ToolAbortedError())));
    let f: ReturnType<typeof TestBed.createComponent<ArchivePage>>;
    let el: HTMLElement;
    const settle = async () => { await new Promise((r) => setTimeout(r, 10)); await f.whenStable(); };
    const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;

    beforeEach(async () => {
      run.mockReset().mockResolvedValue({ op: 'released' });
      record.mockClear();
      TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record } }, { provide: ARCHIVE_RUNNER, useValue: { run } }] });
      f = TestBed.createComponent(ArchivePage);
      el = f.nativeElement;
      document.body.append(el);
      await f.whenStable();
    });
    afterEach(() => el.remove());

    it('opens the last of two quick choices and stops the first', async () => {
      run.mockImplementationOnce(hang).mockResolvedValueOnce(listing('b.txt'));
      pickFiles(el, zip('slow.zip'));
      await settle();
      expect(zoneSaid(el)).toBe('Opening…');
      pickFiles(el, zip('last.zip'));
      await settle();
      expect([zoneName(el), zoneError(el)]).toEqual(['last.zip', undefined]);
      expect(el.textContent).toContain('b.txt');
      expect(el.textContent).not.toContain('Cancelled.');
      expect(run.mock.calls.map(([job]) => job.op)).toEqual(['list', 'list']);
    });

    it('says only why the newer file was refused, not that the older one was stopped', async () => {
      run.mockImplementationOnce(hang);
      pickFiles(el, zip('slow.zip'));
      await settle();
      pickFiles(el, new File([], 'empty.zip'));
      await settle();
      expect(zoneError(el)).toBe('“empty.zip” was not opened. That file is empty.');
      expect(el.textContent).not.toContain('Cancelled.');
      expect(button('Open an archive').disabled).toBe(false);
    });

    it('keeps the open archive on Cancel, announces nothing and moves the focus to the file button', async () => {
      run.mockResolvedValueOnce(listing('a.txt')).mockImplementationOnce(hang);
      pickFiles(el, zip('good.zip'));
      await settle();
      dropFiles(document.body, zip('next.zip'));
      await settle();
      const cancel = button('Cancel');
      cancel.focus();
      cancel.click();
      await settle();
      expect([zoneName(el), zoneError(el), zoneSaid(el)]).toEqual(['good.zip', undefined, '']);
      expect(el.textContent).toContain('Cancelled.');
      expect(document.activeElement).toBe(el.querySelector('input[type=file]'));
    });

    it('adds dropped files to the list, and keeps the focus after Remove', async () => {
      button('Create an archive').click();
      await settle();
      dropFiles(document.body, zip('one.txt'), zip('two.txt'));
      dropFiles(document.body, zip('three.txt'));
      await settle();
      expect(zoneName(el)).toBe('3 files');
      const remove = el.querySelector<HTMLButtonElement>('[aria-label="Remove three.txt"]')!;
      remove.focus();
      remove.click();
      await settle();
      expect(zoneName(el)).toBe('2 files');
      expect(document.activeElement).toBe(el.querySelector('input[type=file]'));
    });

    it('never puts a file name in the statistics, not even a part after the last dot', async () => {
      run.mockRejectedValueOnce(new ToolError('This file is not a ZIP, TAR, TAR.GZ or GZ archive.')).mockResolvedValueOnce({ op: 'released' }).mockResolvedValueOnce(listing('a.txt'));
      pickFiles(el, zip('letter.secret'));
      await settle();
      pickFiles(el, zip('secret-name.zip'));
      await settle();
      expect(record.mock.calls.map(([r]) => (r as { inputExt: string }).inputExt)).toEqual(['other', 'zip']);
      expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
    });
  });
});
