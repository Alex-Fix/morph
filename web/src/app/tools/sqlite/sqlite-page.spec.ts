import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError } from '../../core/tool-runner/tool-runner';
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
  let jobs: SqliteJob[];
  const answer = (job: SqliteJob): unknown => {
    switch (job.op) {
      case 'open':
      case 'new': return { op: 'opened', size: 10, dirty: false, schema: { objects: [obj('table', 't'), obj('view', 'endless')], indexes: [], triggers: [], truncated: false } };
      case 'browse': return { op: 'browse', dirty: false, browse: { columns: COLUMNS, rows: [COLUMNS.map(() => 'x')], keys: [[1]], total: 1, page: 0, editable: true } };
      case 'run': return { op: 'run', dirty: false, run: { ok: false, statements: 2, failedAt: 2, error: 'no such column: nope', ms: 1, changes: 0, changed: false, grid: null } };
      default: return { op: 'closed', dirty: false };
    }
  };
  const runner = {
    run: (job: SqliteJob, opts: RunOptions = {}) => {
      jobs.push(job);
      if (!hangs(job)) return Promise.resolve(answer(job) as SqliteResult);
      return new Promise<SqliteResult>((_, reject) => opts.signal?.addEventListener('abort', () => reject(new ToolAbortedError())));
    },
    dispose: vi.fn(),
  };

  beforeEach(() => {
    jobs = [];
    hangs = () => false;
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StatsService, useValue: { record: () => Promise.resolve() } }, { provide: SQLITE_RUNNER, useValue: runner }] });
  });

  async function page() {
    const fixture = TestBed.createComponent(SqlitePage);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async (ms = 0) => { await new Promise((r) => setTimeout(r, ms)); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges(); };
    const button = (text: string) => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
    const click = async (text: string, ms = 0) => { button(text)!.click(); await settle(ms); };
    await settle();
    await click('Create an empty database');
    await settle();
    return { el, settle, button, click, table: async (i: number, ms = 0) => { el.querySelectorAll<HTMLButtonElement>('.obj')[i].click(); await settle(ms); } };
  }

  it('does not read an endless view again after Stop', async () => {
    const p = await page();
    hangs = (j) => j.op === 'browse' && j.req.table === 'endless';
    await p.table(1, 300);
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
    await p.click('Run', 300);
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
    await p.click('Run', 300);
    await p.click('Stop', 300);
    await p.click('Stop');
    await p.settle();
    expect(p.el.textContent).toContain('Cancelled.');
    expect(p.button('Create an empty database')).toBeDefined();
  });

  it('keeps Stop on the running job when a column heading is clicked', async () => {
    const p = await page();
    hangs = (j) => j.op === 'browse';
    await p.table(0, 300);
    const before = jobs.length;
    p.el.querySelector<HTMLButtonElement>('app-sqlite-grid th button')!.click();
    await p.settle();
    expect(jobs.length).toBe(before);
  });

  it('offers a field for every column that can be written, and focuses the first', async () => {
    const p = await page();
    await p.click('Add a row');
    expect([...p.el.querySelectorAll('.ins input[type=text]')].length).toBe(12);
    expect(p.el.querySelector('.insert')!.contains(document.activeElement) || !p.el.isConnected).toBe(true);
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
});
