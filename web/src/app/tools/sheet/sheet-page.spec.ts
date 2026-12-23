import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { SheetJob, SheetResult } from './sheet-job';
import { ERR } from './sheet-model';
import { SheetPage } from './sheet-page';
import { SHEET_RUNNER } from './sheet-runner';

const opened = (rows: number): SheetResult => ({
  op: 'opened', kind: 'xlsx', active: 0, truncated: null,
  sheets: [{ index: 0, name: 'One', hidden: false }],
  preview: { columns: rows ? ['A'] : [], rows: rows ? [['x']] : [], totalRows: rows, totalCols: rows ? 1 : 0, shownRows: rows, shownCols: rows ? 1 : 0 },
} as unknown as SheetResult);

describe('SheetPage', () => {
  let el: HTMLElement;
  let page: any;
  let stable: () => Promise<unknown>;
  const run = vi.fn<(job: SheetJob) => Promise<SheetResult>>();
  const open = async (name: string) => { page.take([new File(['x'], name)]); await stable(); };

  beforeEach(async () => {
    run.mockReset().mockResolvedValue({ op: 'released' });
    TestBed.configureTestingModule({ providers: [
      provideRouter([]),
      { provide: StatsService, useValue: { record: () => Promise.resolve() } },
      { provide: SHEET_RUNNER, useValue: { run } },
    ] });
    const f = TestBed.createComponent(SheetPage);
    el = f.nativeElement;
    page = f.componentInstance;
    stable = () => f.whenStable();
    await stable();
  });
  afterEach(() => TestBed.resetTestingModule());

  it('keeps the open sheet when the next file is not a spreadsheet, and says what to do with a CSV', async () => {
    run.mockResolvedValueOnce(opened(1));
    await open('good.xlsx');
    expect(el.querySelector('table')).not.toBeNull();
    run.mockRejectedValueOnce(new ToolError(ERR.notSheet, 'unsupported')).mockResolvedValue({ op: 'released' });
    await open('bad.csv');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('use the "CSV to .xlsx" tab');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('“bad.csv” was not opened.');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('“good.xlsx” is still open.');
    expect(el.querySelector('table')).not.toBeNull();
    expect(el.querySelector('.summary')?.textContent).toContain('good.xlsx');
    expect(el.querySelector('.drop')).toBeNull();
    // The next job names the file on screen, not the refused one.
    run.mockResolvedValueOnce({ op: 'export', blob: new Blob(['x']), size: 1, rows: 1, head: 'x', text: 'x' });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    await page.exportSheet();
    expect(run).toHaveBeenLastCalledWith(expect.objectContaining({ op: 'export', name: 'good.xlsx' }), expect.anything());
  });

  it('names the file and releases the worker when the first file fails', async () => {
    run.mockRejectedValueOnce(new ToolError(ERR.notSheet, 'unsupported'));
    await open('bad.csv');
    expect(el.querySelector('[role=alert]')?.textContent).toContain('“bad.csv” was not opened.');
    expect(el.querySelector('[role=alert]')?.textContent).not.toContain('is still open');
    expect(run).toHaveBeenLastCalledWith({ op: 'release' });
  });

  it('moves the focus to the result after Convert, not after a change of the settings', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    document.body.append(el);
    run.mockResolvedValueOnce(opened(1));
    await open('good.xlsx');
    expect(document.activeElement).toBe(document.body);
    run.mockResolvedValueOnce({ op: 'export', blob: new Blob(['x']), size: 1, rows: 1, head: 'x', text: 'x' });
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Convert')!.click();
    await vi.waitFor(async () => { await stable(); expect(document.activeElement).toBe(el.querySelector('[data-result-area]')); });
    expect(document.activeElement!.querySelector('a[download]')).not.toBeNull();
    const json = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'JSON')!;
    json.focus();
    json.click();
    await stable();
    expect(document.activeElement).toBe(json);
  });

  it('offers nothing to save for an empty sheet', async () => {
    run.mockResolvedValueOnce(opened(0));
    await open('empty.xlsx');
    expect(el.textContent).toContain('This sheet is empty, so there is nothing to save.');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Convert')).toBe(false);
    await page.exportSheet();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('says why Make .xlsx is not available yet', async () => {
    page.setMode('create');
    await stable();
    const make = () => [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Make .xlsx')!;
    expect(make().disabled).toBe(true);
    expect(el.textContent).toContain('Paste CSV text or choose a CSV file first.');
    page.csvText.set('a,b');
    await stable();
    expect(make().disabled).toBe(false);
    expect(el.textContent).not.toContain('Paste CSV text or choose a CSV file first.');
  });
});
