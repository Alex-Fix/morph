import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { dropFiles, zoneError, zoneName, zoneSaid } from '../../shared/file-drop.testing';
import { SqliteJob, SqliteResult } from './sqlite-job';
import { ColumnInfo, SchemaObject } from './sqlite-model';
import { SqlitePage } from './sqlite-page';
import { SQLITE_RUNNER } from './sqlite-runner';

const col = (name: string, generated = false): ColumnInfo => ({ name, type: 'TEXT', notNull: false, pk: 0, generated });
const obj = (kind: 'table' | 'view', name: string): SchemaObject => ({ kind, name, columns: [col('a')], rowCount: 1, withoutRowid: false, broken: false, countSkipped: false, editable: kind === 'table' });
const COLUMNS = [...Array.from({ length: 12 }, (_, i) => col(`c${i}`)), col('sum', true)];

describe('SqlitePage', () => {
  /** Jobs for which this is true never answer; they only end when they are stopped, like an endless query. */
  let hangs: (job: SqliteJob) => boolean;
  /** Jobs for which this is true crash the engine. */
  let crashes: (job: SqliteJob) => boolean;
  /** The unsaved state every job except opening reports. */
  let dirty: boolean;
  let runAnswer: Record<string, unknown>;
  let jobs: SqliteJob[];
  const record = vi.fn(async (_: object) => undefined);
  const SAVED = new Blob(['saved']);
  const answer = (job: SqliteJob): unknown => {
    switch (job.op) {
      case 'open':
      case 'new': return { op: 'opened', size: 10, dirty: false, schema: { objects: [obj('table', 't'), obj('view', 'endless')], indexes: [], triggers: [], truncated: false } };
      case 'browse': return { op: 'browse', dirty, browse: { columns: COLUMNS, rows: [COLUMNS.map(() => 'x')], keys: [[1]], total: 1, page: 0, editable: true } };
      case 'run': return { op: 'run', dirty, run: { ok: false, statements: 2, failedAt: 2, error: 'no such column: nope', ms: 1, changes: 0, changed: false, grid: null, ...runAnswer } };
      case 'import': return { op: 'imported', dirty, rows: 1 };
      case 'insert': return { op: 'changed', dirty, changes: 1 };
      case 'schema': return { op: 'schema', dirty, schema: { objects: [obj('table', 't'), obj('view', 'endless')], indexes: [], triggers: [], truncated: false } };
      case 'exportDb': return { op: 'file', dirty: false, blob: SAVED, limited: false };
      default: return { op: 'closed', dirty: false };
    }
  };
  const runner = {
    run: (job: SqliteJob, opts: RunOptions = {}) => {
      jobs.push(job);
      if (crashes(job)) return Promise.reject(new ToolError('trap', 'engine_crash'));
      if (!hangs(job)) return Promise.resolve(answer(job) as SqliteResult);
      return new Promise<SqliteResult>((_, reject) => opts.signal?.addEventListener('abort', () => reject(new ToolAbortedError())));
    },
    dispose: vi.fn(),
  };

  beforeEach(() => {
    jobs = [];
    record.mockClear();
    hangs = () => false;
    crashes = () => false;
    dirty = false;
    runAnswer = {};
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record } }, { provide: SQLITE_RUNNER, useValue: runner }] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function page() {
    const fixture = TestBed.createComponent(SqlitePage);
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el); // focus only works in the document
    const settle = async (ms = 0) => { await new Promise((r) => setTimeout(r, ms)); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
    /** Waits for something the page does later (Stop appears after a delay), however slow the machine is. */
    const until = async (what: string, ok: () => boolean) => {
      const end = Date.now() + 4000;
      while (!ok()) {
        if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
        await settle(20);
      }
    };
    const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
    const click = async (text: string) => { button(text)!.click(); await settle(); };
    const stoppable = () => until('Stop', () => !!button('Stop'));
    const text = () => el.textContent!;
    await settle();
    await click('Create an empty database');
    await until('the rows', () => !!el.querySelector('app-sqlite-grid') && !button('Add a row')!.disabled);
    return { fixture, el, settle, until, button, click, stoppable, text, table: async (i: number) => { el.querySelectorAll<HTMLButtonElement>('.obj')[i].click(); await settle(); } };
  }

  it('does not read an endless view again after Stop', async () => {
    const p = await page();
    hangs = (j) => j.op === 'browse' && j.req.table === 'endless';
    await p.table(1);
    await p.stoppable();
    const before = jobs.length;
    await p.click('Stop');
    await p.settle();
    expect(jobs.slice(before).map((j) => j.op)).toEqual(['new']);
    expect(p.button('Stop')).toBeUndefined();
    expect(p.el.textContent).toContain('Stopped.');
    await p.table(0);
    expect(p.el.querySelector('app-sqlite-grid')).not.toBeNull();
  });

  it('reads the open table again when a query was stopped', async () => {
    const p = await page();
    await p.click('SQL');
    hangs = (j) => j.op === 'run';
    await p.click('Run');
    await p.stoppable();
    const before = jobs.length;
    await p.click('Stop');
    await p.settle();
    expect(jobs.slice(before).map((j) => j.op)).toEqual(['new', 'browse']);
    expect(p.button('Run')!.disabled).toBe(false);
  });

  it('can stop opening the saved copy too, which closes the database', async () => {
    const p = await page();
    await p.click('SQL');
    hangs = (j) => j.op === 'run' || j.op === 'new';
    await p.click('Run');
    await p.stoppable();
    await p.click('Stop');
    await p.until('the reopening text', () => p.text().includes('Opening the last saved copy again…'));
    expect(p.text()).toContain('Stopping now closes the database.');
    await p.click('Stop');
    await p.settle();
    expect(p.text()).toContain('Stopped before the last saved copy was open again, so the database was closed.');
    expect(p.button('Create an empty database')).toBeDefined();
  });

  it('keeps Stop on the running job when a column heading is clicked', async () => {
    const p = await page();
    hangs = (j) => j.op === 'browse';
    await p.table(0);
    await p.stoppable();
    const before = jobs.length;
    p.el.querySelector<HTMLButtonElement>('app-sqlite-grid th button')!.click();
    await p.settle();
    expect(jobs.length).toBe(before);
  });

  it('offers a field for every column that can be written, and focuses the first', async () => {
    const p = await page();
    await p.click('Add a row');
    expect([...p.el.querySelectorAll('.ins input[type=text]')].length).toBe(12);
    expect(p.el.querySelector('.insert')!.contains(document.activeElement)).toBe(true);
  });

  it('shows a SQL error once, next to the Run button', async () => {
    const p = await page();
    await p.click('SQL');
    await p.click('Run');
    const errors = p.el.querySelectorAll('[role=alert]');
    expect(errors).toHaveLength(1);
    expect(errors[0].closest('section')!.contains(p.button('Run')!)).toBe(true);
    expect(errors[0].textContent).toBe('Statement 2 of 2 failed: no such column: nope. The statements before it were already applied.');
    await p.click('Browse');
    expect(p.el.querySelector('[role=alert]')).toBeNull();
  });

  it('moves the focus to the result after Run, but not after the shortcut in the editor', async () => {
    runAnswer = { ok: true, failedAt: null, error: null, grid: { columns: ['a'], rows: [['x']] } };
    const p = await page();
    await p.click('SQL');
    const run = p.button('Run')!;
    run.focus();
    await (p.fixture.componentInstance as unknown as { runSql(): Promise<void> }).runSql(); // what the editor calls on Ctrl+Enter
    await p.settle();
    const area = p.el.querySelector('[data-result-area]');
    expect(area).not.toBeNull();
    expect(document.activeElement).not.toBe(area);
    await p.click('Run');
    await p.until('the focus', () => document.activeElement === p.el.querySelector('[data-result-area]'));
    expect(document.activeElement!.textContent).toContain('Rows returned: 1.');
  });

  it('moves the focus to the new table after a CSV import', async () => {
    const p = await page();
    const c = p.fixture.componentInstance as unknown as { importName: string; importing: { set(v: unknown): void } };
    c.importName = 't';
    c.importing.set({ text: 'a\n1', fileName: 't.csv' });
    await p.settle();
    await p.click('Import');
    await p.until('the focus', () => document.activeElement === p.el.querySelector('[data-result-area]'));
    expect(document.activeElement!.textContent).toContain('Imported 1 rows into a new table.');
  });

  it('brings a SQL error into view after Run', async () => {
    const seen: string[] = [];
    const proto = Element.prototype as { scrollIntoView?: unknown };
    const old = proto.scrollIntoView;
    proto.scrollIntoView = function (this: Element) { seen.push(this.getAttribute('role') ?? ''); };
    try {
      const p = await page();
      await p.click('SQL');
      await p.click('Run');
      await p.until('the scroll', () => seen.includes('alert'));
      expect(document.activeElement).not.toBe(p.el.querySelector('[data-result-area]'));
    } finally {
      proto.scrollIntoView = old;
    }
  });

  it('ignores the second click of a double click on Stop', async () => {
    const p = await page();
    await p.click('SQL');
    hangs = (j) => j.op === 'run' || j.op === 'new';
    await p.click('Run');
    await p.stoppable();
    const before = jobs.length;
    const stop = p.button('Stop')!;
    stop.click();
    // Only promise callbacks run between the clicks, so the 250 ms delay cannot pass here.
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(jobs.slice(before).map((j) => j.op)).toEqual(['new']);
    stop.click();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await p.settle();
    expect(p.button('Download database')).toBeDefined();
    expect(p.text()).not.toContain('the database was closed');
  });

  it('asks before Stop loses unsaved changes, and goes on when that is declined', async () => {
    const confirm = vi.spyOn(document.defaultView!, 'confirm').mockReturnValue(false);
    const p = await page();
    dirty = true;
    await p.table(0);
    expect(p.text()).toContain('Unsaved changes');
    await p.click('SQL');
    hangs = (j) => j.op === 'run';
    await p.click('Run');
    await p.stoppable();
    const before = jobs.length;
    await p.click('Stop');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(jobs.length).toBe(before);
    expect(p.button('Stop')).toBeDefined();

    confirm.mockReturnValue(true);
    dirty = false;
    await p.click('Stop');
    await p.until('the note', () => p.text().includes('so changes since then are lost.'));
    expect(jobs.slice(before).map((j) => j.op)).toEqual(['new', 'browse']);
    expect(p.text()).not.toContain('Unsaved changes');
  });

  it('goes back to the last download after Stop', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const p = await page();
    await p.click('Download database');
    await p.click('SQL');
    hangs = (j) => j.op === 'run';
    await p.click('Run');
    await p.stoppable();
    const before = jobs.length;
    await p.click('Stop');
    await p.settle();
    expect(jobs[before]).toEqual({ op: 'open', file: SAVED });
    expect((jobs[before] as { file: Blob }).file).toBe(SAVED);
  });

  it('opens the saved copy again after the engine crashed', async () => {
    const p = await page();
    await p.click('SQL');
    crashes = (j) => j.op === 'run';
    runner.dispose.mockClear();
    const before = jobs.length;
    await p.click('Run');
    await p.until('the error', () => !!p.el.querySelector('[role=alert]'));
    expect(runner.dispose).toHaveBeenCalled();
    expect(jobs.slice(before).map((j) => j.op)).toEqual(['run', 'new', 'browse']);
    expect(p.el.querySelector('[role=alert]')!.textContent).toContain('The database engine stopped.');
    expect(p.button('Run')!.disabled).toBe(false);
  });

  it('treats a worker that did not load like a crash: a new worker, the saved copy again, and only the kind in statistics', async () => {
    const p = await page();
    await p.click('SQL');
    let failed = false;
    crashes = () => false;
    const real = runner.run;
    vi.spyOn(runner, 'run').mockImplementation((job: SqliteJob, opts?: RunOptions) => {
      if (job.op !== 'run' || failed) return real(job, opts);
      failed = true;
      jobs.push(job);
      return Promise.reject(new ToolError('The tool stopped unexpectedly.', 'load_failed'));
    });
    runner.dispose.mockClear();
    record.mockClear();
    const before = jobs.length;
    await p.click('Run');
    await p.until('the crash text', () => p.text().includes('The database engine stopped.'));
    expect(jobs.slice(before).map((j) => j.op)).toEqual(['run', 'new', 'browse']);
    expect(runner.dispose).toHaveBeenCalledTimes(1);
    expect(p.text()).not.toContain('The tool stopped unexpectedly.');
    expect(record.mock.calls.map(([e]) => (e as { error?: { message: string } }).error?.message)).toEqual(['load_failed']);
  });

  it('closes the database when opening the saved copy crashes too', async () => {
    const p = await page();
    await p.click('SQL');
    crashes = (j) => j.op === 'run' || j.op === 'new';
    await p.click('Run');
    await p.until('the closed page', () => !!p.button('Create an empty database'));
    expect(p.el.querySelector('[role=alert]')!.textContent).toContain('The database engine stopped.');
  });

  it('starts nothing again when the page is left during a job', async () => {
    const p = await page();
    await p.click('SQL');
    hangs = (j) => j.op === 'run';
    await p.click('Run');
    const before = jobs.length;
    p.fixture.destroy();
    await new Promise((r) => setTimeout(r, 0));
    expect(jobs.length).toBe(before);
  });

  it('starts nothing again when the page is left while the saved copy is opened', async () => {
    const p = await page();
    await p.click('SQL');
    hangs = (j) => j.op === 'run' || j.op === 'new';
    await p.click('Run');
    await p.stoppable();
    await p.click('Stop');
    const before = jobs.length;
    expect(jobs[before - 1].op).toBe('new');
    p.fixture.destroy();
    await new Promise((r) => setTimeout(r, 0));
    expect(jobs.length).toBe(before);
  });

  it('does not say that statements were applied when reading the rows again was stopped or crashed', async () => {
    const p = await page();
    await p.click('SQL');
    runAnswer = { changed: true };
    await p.click('Run');
    await p.until('the error', () => p.text().includes('already applied'));
    hangs = (j) => j.op === 'browse';
    await p.click('Run');
    await p.stoppable();
    await p.click('Stop');
    await p.until('the note', () => p.text().includes('Stopped.'));
    expect(p.text()).not.toContain('already applied');

    hangs = () => false;
    await p.table(0);
    await p.click('SQL');
    crashes = (j) => j.op === 'browse';
    await p.click('Run');
    await p.until('the crash', () => p.text().includes('The database engine stopped.'));
    expect(p.text()).not.toContain('already applied');
  });

  it('keeps focus next to the form after adding a row', async () => {
    const p = await page();
    const add = async () => {
      p.button('Add row')!.focus();
      await p.click('Add row');
      await p.until('the end of the job', () => !p.button('Add a row')!.disabled);
      await p.settle();
    };
    await p.click('Add a row');
    await add();
    expect(p.button('Add row')).toBeUndefined();
    expect(document.activeElement).toBe(p.button('Add a row'));
  });

  it('scrolls Stop into view', async () => {
    const seen: string[] = [];
    const proto = Element.prototype as { scrollIntoView?: unknown };
    const old = proto.scrollIntoView;
    proto.scrollIntoView = function (this: Element) { seen.push(this.className); };
    try {
      const p = await page();
      hangs = (j) => j.op === 'browse';
      await p.table(0);
      await p.stoppable();
      expect(seen.some((c) => c.includes('slow'))).toBe(true);
    } finally {
      proto.scrollIntoView = old;
    }
  });

  it('clears an old note when the next action starts', async () => {
    for (const act of ['Add a row', 'Apply', 'c0']) {
      const p = await page();
      p.el.querySelectorAll<HTMLButtonElement>('button.cell')[12].click(); // the calculated column
      await p.settle();
      expect(p.text()).toContain('This column is calculated');
      await p.click(act);
      expect(p.text()).not.toContain('This column is calculated');
      p.fixture.destroy();
    }
  });

  /** A file with the start of a SQLite database (page size 4096). */
  const db = (name: string) => new File([new Uint8Array([...new TextEncoder().encode('SQLite format 3\0'), 0x10, 0])], name);
  const ready = (p: Awaited<ReturnType<typeof page>>, name: string) => p.until(name, () => zoneName(p.el) === name && !p.button('Download database')!.disabled);

  it('keeps the open database after a bad file, without a question about unsaved changes', async () => {
    const confirm = vi.spyOn(document.defaultView!, 'confirm').mockReturnValue(false);
    const p = await page();
    dropFiles(document.body, db('one.db'));
    await ready(p, 'one.db');
    expect(zoneSaid(p.el)).toBe('“one.db” opened.');
    dirty = true;
    await p.table(0);
    const before = jobs.length;
    const bad: [File, string][] = [
      [new File(['not a database at all'], 'notes.txt'), 'This file is not a SQLite database (it does not start with "SQLite format 3").'],
      [new File([], 'empty.db'), 'That file is empty.'],
    ];
    for (const [file, reason] of bad) {
      expect(dropFiles(document.body, file)).toBe(true);
      await p.until('the error', () => !!zoneError(p.el)?.includes(file.name));
      expect(zoneError(p.el)).toBe(`“${file.name}” was not opened. ${reason} “one.db” is still open.`);
    }
    expect(confirm).not.toHaveBeenCalled();
    expect(jobs.length).toBe(before);
    expect(p.el.querySelector('app-sqlite-grid')).not.toBeNull();

    // Slow enough for "Opening…" to be on screen, so a wrong "opened" afterwards would show.
    const slow = db('two.db');
    const head = await slow.slice(0, 18).arrayBuffer();
    vi.spyOn(slow, 'slice').mockReturnValue({ arrayBuffer: () => new Promise((r) => setTimeout(() => r(head), 60)) } as unknown as Blob);
    dropFiles(document.body, slow);
    await p.until('the check', () => zoneSaid(p.el) === 'Opening…');
    await p.until('the question', () => confirm.mock.calls.length === 1);
    await p.settle();
    expect([zoneName(p.el), zoneSaid(p.el), jobs.length]).toEqual(['one.db', '', before]);
    expect(p.text()).toContain('Unsaved changes');
    confirm.mockReturnValue(true);
    dirty = false;
    dropFiles(document.body, db('two.db'));
    await ready(p, 'two.db');
    expect(p.text()).not.toContain('Unsaved changes');
  });

  it('shows the reason of the engine once, next to the file button', async () => {
    const p = await page();
    const real = runner.run;
    vi.spyOn(runner, 'run').mockImplementation((job, o) => (job.op === 'open' ? Promise.reject(new ToolError('This database could not be read. It may be damaged, encrypted or cut short.', 'damaged')) : real(job, o)));
    dropFiles(document.body, db('secret-bad.db'));
    await p.until('the error', () => !!zoneError(p.el));
    expect(zoneError(p.el)).toBe('“secret-bad.db” was not opened. This database could not be read. It may be damaged, encrypted or cut short. “database.db” is still open.');
    expect(p.el.querySelectorAll('[role=alert]')).toHaveLength(1);
    expect(p.el.querySelector('app-sqlite-grid')).not.toBeNull();
    expect(record).toHaveBeenCalled();
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });

  it('opens a file after the job that was started while it was checked', async () => {
    const p = await page();
    let finish!: () => void;
    const real = runner.run;
    vi.spyOn(runner, 'run').mockImplementation((job, o) => (job.op === 'browse' ? new Promise<SqliteResult>((ok) => { finish = () => ok(answer(job) as SqliteResult); }) : real(job, o)));
    const slow = db('next.db');
    const head = await slow.slice(0, 18).arrayBuffer();
    let read!: () => void;
    vi.spyOn(slow, 'slice').mockReturnValue({ arrayBuffer: () => new Promise((r) => { read = () => r(head); }) } as unknown as Blob);
    dropFiles(document.body, slow);
    await p.settle();
    await p.table(0);
    read();
    await p.settle(30);
    expect([zoneName(p.el), zoneSaid(p.el)]).toEqual(['database.db', 'Opening…']);
    const done = finish;
    finish = () => undefined;
    done();
    await p.until('the file', () => zoneName(p.el) === 'next.db');
    finish();
  });

  it('moves the focus to the file button when the database is closed', async () => {
    const p = await page();
    p.button('Close')!.focus();
    await p.click('Close');
    await p.until('the closed page', () => !!p.button('Create an empty database'));
    await p.settle();
    expect(document.activeElement).toBe(p.el.querySelector('app-file-drop input'));
  });
});
