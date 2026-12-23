import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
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
    page.take([new File(['x'], 'good.zip')]);
    await f.whenStable();
    expect(el.textContent).toContain('a.txt');
    run.mockRejectedValueOnce(new ToolError('This file is not a ZIP, TAR, TAR.GZ or GZ archive.')).mockResolvedValue({ op: 'released' });
    page.take([new File(['x'], 'bad.txt')]);
    await f.whenStable();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('“bad.txt” was not opened. This file is not a ZIP');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('“good.zip” is still open.');
    expect(el.querySelector('.summary')?.textContent).toContain('good.zip');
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
    page.take([new File(['x'], 'a.txt')]);
    await f.whenStable();
    await page.create();
    await f.whenStable();
    const area = el.querySelector('[data-result-area]')!;
    expect(area.querySelector('a[download]')).not.toBeNull();
    expect(document.activeElement).toBe(area);
    expect(el.querySelector(`#${area.getAttribute('aria-describedby')}`)!.textContent).toContain('archive.zip');
    el.remove();
  });
});
