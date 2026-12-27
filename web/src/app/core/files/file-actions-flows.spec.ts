import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { dropFiles } from '../../shared/file-drop.testing';
import { parseCsv } from '../../tools/csv/csv-parse';
import { CSV_RUNNER } from '../../tools/csv/csv-runner';
import { SQLITE_RUNNER } from '../../tools/sqlite/sqlite-runner';
import { CHROME_RUNTIME } from '../extension/extension-bridge';
import { StatsService } from '../stats/stats.service';
import { RECENT_ACTIONS_KEY } from '../tools/tool-prefs';
import { FileHandoff } from './file-handoff';

const record = vi.fn((_event?: unknown) => Promise.resolve());

/** The whole app. Only the workers are replaced. `dirty` is what the database engine reports after a statement. */
async function start(url: string) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
      { provide: CHROME_RUNTIME, useValue: null },
      { provide: StatsService, useValue: { start: vi.fn(), record, enabled: () => true } },
      { provide: CSV_RUNNER, useValue: { run: async (job: never) => parseCsv(job), dispose: () => undefined } },
      {
        provide: SQLITE_RUNNER,
        useValue: {
          run: async (job: { op: string }) => job.op === 'run'
            ? { op: 'run', dirty: true, run: { ok: true, statements: 1, ms: 1, changes: 1, changed: true, grid: null } }
            : { op: 'opened', size: 10, dirty: false, schema: { objects: [], indexes: [], triggers: [], truncated: false } },
          dispose: () => undefined,
        },
      },
    ],
  });
  const f = TestBed.createComponent(App);
  const el = f.nativeElement as HTMLElement;
  document.body.append(el);
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  await f.whenStable();
  const main = () => el.querySelector<HTMLElement>('main')!;
  const until = (check: () => void) => vi.waitFor(async () => { await f.whenStable(); check(); }, { timeout: 8000, interval: 20 });
  const button = (name: string) => Array.from(main().querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent!.trim() === name);
  const action = (label: string) => Array.from(main().querySelectorAll<HTMLButtonElement>('ul.actions button')).find((b) => b.querySelector('.name')!.textContent === label);
  const drop = async (...files: File[]) => { dropFiles(main(), ...files); await f.whenStable(); };
  return { f, el, router, main, until, button, action, drop };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  record.mockClear();
  Element.prototype.scrollIntoView ??= () => undefined;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => {
  document.querySelectorAll('app-root, div[id^=root]').forEach((e) => e.remove());
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('real unsaved edits when a file is chosen for the same tool', () => {
  it('CSV: a changed cell survives "no", and goes on "yes"', async () => {
    const a = await start('/csv');
    const cells = () => Array.from(a.main().querySelectorAll<HTMLInputElement>('input.cell:not(.hd)'), (c) => c.value);
    await TestBed.inject(FileHandoff).choose([new File(['name,age\nAda,36'], 'first.csv')]);
    await a.until(() => expect(a.action('Edit a CSV file')).toBeDefined());
    // Nothing to lose yet: no question.
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    a.action('Edit a CSV file')!.click();
    await a.until(() => expect(a.button('Edit table')).toBeDefined());
    expect(confirm).not.toHaveBeenCalled();

    a.button('Edit table')!.click();
    await a.until(() => expect(cells()).toContain('Ada'));
    const cell = a.main().querySelector<HTMLInputElement>('input.cell:not(.hd)')!;
    cell.value = 'Grace';
    cell.dispatchEvent(new Event('change'));
    await a.until(() => expect(a.main().textContent).toContain('unsaved changes'));

    const next = new File(['name,age\nAlan,41'], 'second.csv');
    await TestBed.inject(FileHandoff).choose([next]);
    await a.f.whenStable();
    expect(confirm).toHaveBeenCalledOnce();
    expect(a.router.url).toBe('/csv');
    expect(cells()).toContain('Grace');
    expect(a.main().textContent).not.toContain('second.csv');
    expect(TestBed.inject(FileHandoff).held()).toEqual([]);

    // The same from Ctrl+K: on "no" the file is still in that window, and the table is as it was.
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    const pal = a.el.querySelector<HTMLDialogElement>('app-palette dialog')!;
    dropFiles(pal, next);
    await a.until(() => expect(pal.querySelector('#pal-held')?.textContent).toContain('second.csv'));
    pal.querySelector<HTMLElement>('[role=option]')!.click();
    await a.until(() => expect(confirm).toHaveBeenCalledTimes(2));
    await a.f.whenStable();
    expect(pal.open).toBe(true);
    expect(pal.querySelector('#pal-held')?.textContent).toContain('second.csv');
    expect(cells()).toContain('Grace');
    expect(TestBed.inject(FileHandoff).take('csv')).toBeNull();
    pal.close();

    confirm.mockReturnValue(true);
    await TestBed.inject(FileHandoff).choose([next]);
    await a.until(() => expect(a.action('Edit a CSV file')).toBeDefined());
    a.action('Edit a CSV file')!.click();
    await a.until(() => expect(a.main().textContent).toContain('second.csv'));
    expect(a.main().textContent).toContain('Alan');
    expect(a.main().textContent).not.toContain('Grace');
    expect(a.main().textContent).not.toContain('unsaved changes');
  });

  it('SQLite: after a statement that changed the database, "no" keeps it and "yes" replaces it', async () => {
    const a = await start('/sqlite');
    const db = (name: string) => new File(['SQLite format 3\0\x10\0' + '\0'.repeat(512)], name);
    await a.drop(db('first.sqlite'));
    await a.until(() => expect(a.button('Run')).toBeDefined());
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    a.button('Run')!.click();
    await a.until(() => expect(a.main().textContent).toContain('Unsaved changes'));

    await TestBed.inject(FileHandoff).choose([db('second.sqlite')]);
    await a.f.whenStable();
    expect(confirm).toHaveBeenCalledOnce();
    expect(a.router.url).toBe('/sqlite');
    expect(a.main().textContent).toContain('first.sqlite');
    expect(a.main().textContent).not.toContain('second.sqlite');
    expect(TestBed.inject(FileHandoff).held()).toEqual([]);

    confirm.mockReturnValue(true);
    await TestBed.inject(FileHandoff).choose([db('second.sqlite')]);
    await a.until(() => expect(a.router.url).toBe('/open'));
  }, 30_000);
});

describe('privacy of a secret file name and a secret typed', () => {
  const SECRET = /zyxsecret/i;

  it('choose, list of actions, action: only the fixed id of the action is stored, nothing else leaves memory', async () => {
    const a = await start('/');
    const push = vi.spyOn(TestBed.inject(Location), 'go');
    const replace = vi.spyOn(TestBed.inject(Location), 'replaceState');
    await a.drop(new File(['a,b\nzyxsecret-cell,2'], 'zyxsecret-salaries.csv'));
    await a.until(() => expect(a.action('Turn a CSV file into Excel')).toBeDefined());
    a.action('Turn a CSV file into Excel')!.click();
    await a.until(() => expect(a.router.url).toBe('/sheet'));
    expect(push).toHaveBeenCalled();
    expect({ ...localStorage }[RECENT_ACTIONS_KEY]).toBe('["sheet-excel"]');
    expect(JSON.stringify([push.mock.calls, replace.mock.calls, location.href, history.state, { ...localStorage }, { ...sessionStorage }, record.mock.calls])).not.toMatch(SECRET);
  }, 30_000);

  it('a secret typed next to a job, then Enter on the home page', async () => {
    const a = await start('/');
    const push = vi.spyOn(TestBed.inject(Location), 'go');
    const replace = vi.spyOn(TestBed.inject(Location), 'replaceState');
    const box = a.main().querySelector<HTMLInputElement>('input.search')!;
    box.value = 'shrink photo zyxsecret';
    box.dispatchEvent(new Event('input'));
    await a.f.whenStable();
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await a.until(() => expect(a.router.url).toBe('/photo'));
    expect({ ...localStorage }[RECENT_ACTIONS_KEY]).toBe('["photo-resize"]');
    expect(JSON.stringify([push.mock.calls, replace.mock.calls, location.href, history.state, { ...localStorage }, { ...sessionStorage }, record.mock.calls])).not.toMatch(SECRET);
  });
});
