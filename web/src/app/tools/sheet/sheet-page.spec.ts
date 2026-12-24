import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { dropFiles, pickFiles, zoneError, zoneName, zoneSaid } from '../../shared/file-drop.testing';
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
  const record = vi.fn(async (_: object) => undefined);
  const open = async (name: string) => { page.onSheet([new File(['x'], name)]); await stable(); };

  beforeEach(async () => {
    record.mockClear();
    run.mockReset().mockResolvedValue({ op: 'released' });
    TestBed.configureTestingModule({ providers: [
      provideRouter([]),
      { provide: StatsService, useValue: { record } },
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
    expect(zoneName(el)).toBe('good.xlsx');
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

  const settle = async () => { await new Promise((r) => setTimeout(r, 10)); await stable(); };

  it('opens the last of two quick choices and stops the first', async () => {
    run.mockImplementationOnce((...a: unknown[]) => new Promise((_ok, no) => (a[1] as { signal: AbortSignal }).signal.addEventListener('abort', () => no(new ToolAbortedError())))).mockResolvedValueOnce(opened(1));
    pickFiles(el, new File(['x'], 'slow.xlsx'));
    await settle();
    expect(zoneSaid(el)).toBe('Opening…');
    pickFiles(el, new File(['x'], 'last.xlsx'));
    await settle();
    expect([zoneName(el), zoneError(el)]).toEqual(['last.xlsx', undefined]);
    expect(el.textContent).not.toContain('Cancelled.');
  });

  it('keeps the CSV file after a bad one, and the focus after Remove', async () => {
    document.body.append(el);
    page.setMode('create');
    await stable();
    dropFiles(document.body, new File(['PK\x03\x04'], 'book.xlsx'));
    await settle();
    expect(zoneError(el)).toBe('“book.xlsx” was not opened. That file does not look like text. Choose a UTF-8 text file instead.');
    dropFiles(document.body, new File(['a,b'], 'a.csv'));
    await settle();
    expect([zoneName(el), zoneError(el), el.querySelector('textarea')]).toEqual(['a.csv', undefined, null]);
    dropFiles(document.body, new File([], 'empty.csv'));
    await settle();
    expect(zoneError(el)).toBe('“empty.csv” was not opened. That file is empty. “a.csv” is still open.');
    expect(zoneName(el)).toBe('a.csv');
    const remove = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Remove')!;
    remove.focus();
    remove.click();
    await settle();
    expect([zoneName(el), zoneError(el)]).toEqual([undefined, undefined]);
    expect(document.activeElement).toBe(el.querySelector('input[type=file]'));
    el.remove();
  });

  it('keeps the message about a CSV that was refused while the other tab was shown', async () => {
    page.setMode('create');
    await stable();
    const bad = new File(['x'], 'bad.csv');
    let fail!: () => void;
    bad.arrayBuffer = () => new Promise((_, no) => { fail = () => no(new Error('gone')); });
    pickFiles(el, bad);
    page.setMode('open');
    fail();
    await settle();
    expect(zoneError(el)).toBeUndefined();
    page.setMode('create');
    await settle();
    expect(zoneError(el)).toBe('“bad.csv” was not opened. This file could not be read.');
  });

  it('opens a CSV file in UTF-16 without a byte order mark, whose encoding is chosen on the page', async () => {
    page.setMode('create');
    await stable();
    pickFiles(el, new File([new Uint8Array([97, 0, 44, 0, 98, 0])], 'a.csv'));
    await settle();
    expect([zoneName(el), zoneError(el)]).toEqual(['a.csv', undefined]);
  });

  it('never puts a file name in the statistics', async () => {
    run.mockRejectedValueOnce(new ToolError(ERR.notSheet, 'unsupported')).mockResolvedValueOnce({ op: 'released' }).mockResolvedValueOnce(opened(1));
    await open('letter.secret');
    await open('secret-name.xlsx');
    expect(record.mock.calls.map(([r]) => (r as { inputExt: string }).inputExt)).toEqual(['other', 'xlsx']);
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });
});
