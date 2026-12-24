import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { dropFiles, pickFiles, zoneError, zoneName, zoneSaid } from '../../shared/file-drop.testing';
import { CsvPage } from './csv-page';
import { CsvJob, parseCsv } from './csv-parse';
import { CSV_RUNNER } from './csv-runner';

describe('CsvPage files', () => {
  let f: ReturnType<typeof TestBed.createComponent<CsvPage>>;
  let el: HTMLElement;
  const run = vi.fn();
  const record = vi.fn(async (_: object) => undefined);
  const csv = (name: string, text = 'a,b\n1,2') => new File([text], name, { type: 'text/csv' });
  const settle = async () => { await new Promise((r) => setTimeout(r, 10)); await f.whenStable(); };
  const cell = () => el.querySelector<HTMLInputElement>('td .cell, td:not(.idx)')?.textContent;
  const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text)!;
  const paste = (text: string) => {
    document.body.dispatchEvent(Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: () => text, files: [] } }));
  };

  beforeEach(async () => {
    record.mockClear();
    run.mockReset().mockImplementation(async (job: CsvJob) => parseCsv(job));
    TestBed.configureTestingModule({ providers: [{ provide: CSV_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record } }] });
    f = TestBed.createComponent(CsvPage);
    el = f.nativeElement;
    document.body.append(el);
    await f.whenStable();
  });
  afterEach(() => { el.remove(); vi.restoreAllMocks(); });

  it('refuses a bad file first, opens a good one, and keeps it after a bad one', async () => {
    pickFiles(el, new File(['\0\0'], 'photo.png', { type: 'image/png' }));
    await settle();
    expect(zoneError(el)).toBe('“photo.png” was not opened. That file does not look like text. Choose a UTF-8 text file instead.');
    pickFiles(el, csv('a.csv'));
    await settle();
    expect([zoneError(el), zoneName(el), zoneSaid(el), cell()]).toEqual([undefined, 'a.csv', '“a.csv” opened.', '1']);
    for (const bad of [csv('empty.csv', ''), csv('open.csv', 'a\n"x')]) {
      expect(dropFiles(document.body, bad)).toBe(true);
      await settle();
      expect(zoneError(el)).toMatch(new RegExp(`^“${bad.name}” was not opened\\..*“a.csv” is still open\\.$`));
      expect([zoneName(el), cell()]).toEqual(['a.csv', '1']);
    }
  });

  it('opens the last of two quick choices', async () => {
    let first!: (v: unknown) => void;
    run.mockReturnValueOnce(new Promise((r) => { first = r; }));
    pickFiles(el, csv('slow.csv'));
    await settle();
    expect(zoneSaid(el)).toBe('Opening…');
    pickFiles(el, csv('last.csv', 'a\n9'));
    await settle();
    first(parseCsv({ text: 'a\n5' }));
    await settle();
    expect([zoneName(el), cell()]).toEqual(['last.csv', '9']);
  });

  it('asks about unsaved changes only for a file that can be opened, and keeps them when that is declined', async () => {
    const confirm = vi.spyOn(document.defaultView!, 'confirm').mockReturnValue(false);
    pickFiles(el, csv('a.csv'));
    await settle();
    button('Edit table').click();
    await settle();
    button('Add row at the end').click();
    await settle();
    expect(el.querySelector('app-file-drop .open strong')!.textContent).toBe('unsaved changes');
    dropFiles(document.body, csv('empty.csv', ''));
    await settle();
    expect(confirm).not.toHaveBeenCalled();
    // Slow enough for "Opening…" to be on screen, so a wrong "opened" afterwards would show.
    run.mockImplementationOnce(async (job: CsvJob) => { await new Promise((r) => setTimeout(r, 30)); return parseCsv(job); });
    dropFiles(document.body, csv('b.csv'));
    await settle();
    expect(zoneSaid(el)).toBe('Opening…');
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await settle();
    expect([zoneName(el), zoneSaid(el)]).toEqual(['a.csv', '']);
    expect(el.querySelector('app-file-drop')!.textContent).toContain('unsaved changes');
    confirm.mockReturnValue(true);
    dropFiles(document.body, csv('b.csv'));
    await settle();
    expect(zoneName(el)).toBe('b.csv');
    expect(el.querySelector('app-file-drop')!.textContent).not.toContain('unsaved changes');
  });

  it('counts text that is still being typed in a cell as a change, and never writes it into the next table', async () => {
    const confirm = vi.spyOn(document.defaultView!, 'confirm').mockReturnValue(false);
    pickFiles(el, csv('a.csv'));
    await settle();
    button('Edit table').click();
    await settle();
    const input = () => el.querySelector<HTMLInputElement>('td input.cell')!;
    const type = (text: string) => {
      const i = input();
      i.focus();
      i.value = text;
      // As a browser does it: the change comes when the field loses the focus.
      i.addEventListener('blur', () => i.dispatchEvent(new Event('change', { bubbles: true })), { once: true });
    };
    type('typed');
    dropFiles(document.body, csv('b.csv', 'a,b\n8,9'));
    await settle();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect([zoneName(el), input().value]).toEqual(['a.csv', 'typed']);
    expect(document.activeElement).toBe(input());
    confirm.mockReturnValue(true);
    type('again');
    dropFiles(document.body, csv('b.csv', 'a,b\n8,9'));
    await settle();
    expect(zoneName(el)).toBe('b.csv');
    expect(el.textContent).not.toContain('unsaved changes');
    button('Edit table').click();
    await settle();
    expect(input().value).toBe('8');
  });

  it('opens pasted text, and never puts a file name in the statistics', async () => {
    paste('x\n7');
    await settle();
    expect([zoneName(el), cell()]).toEqual(['Pasted text', '7']);
    pickFiles(el, csv('secret-name.csv'));
    await settle();
    pickFiles(el, csv('secret-open.csv', 'a\n"x'));
    await settle();
    expect(record).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });
});
