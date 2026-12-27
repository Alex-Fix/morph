import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { ARCHIVE_RUNNER } from '../../tools/archive/archive-runner';
import { parseCsv } from '../../tools/csv/csv-parse';
import { CSV_RUNNER } from '../../tools/csv/csv-runner';
import { docx, para, text } from '../../tools/docs/docx-fixture';
import { JSON_RUNNER } from '../../tools/json/json-runner';
import { PDF_RUNNER } from '../../tools/pdf/pdf-runner';
import { QUERY_RUNNER } from '../../tools/query/jq-runner';
import { SHEET_RUNNER } from '../../tools/sheet/sheet-runner';
import { SQLITE_RUNNER } from '../../tools/sqlite/sqlite-runner';
import { ExtensionArrival } from '../extension/extension-arrival';
import { CHROME_RUNTIME } from '../extension/extension-bridge';
import { Handoff } from '../handoff/handoff';
import { TABS, TabTool } from '../search/tabs';
import { StatsService } from '../stats/stats.service';
import { FileAction, fileActions } from './file-actions';
import { FileHandoff } from './file-handoff';

// Outside a browser the package resolves to its Node build, which does not take the page's array buffer.
vi.mock('mammoth', () => {
  const api = { images: { imgElement: () => undefined }, convertToHtml: async () => ({ value: '<p>Hello</p>', messages: [] }), extractRawText: async () => ({ value: 'Hello' }) };
  return { ...api, default: api };
});

const record = vi.fn(() => Promise.resolve());
const csvPreview = { columns: ['A'], rows: [['x']], totalRows: 1, totalCols: 1, shownRows: 1, shownCols: 1 };
/** Only the workers are replaced: the pages, the router and the files are real. */
const runner = (answer: (job: any) => unknown) => ({ useValue: { run: async (job: any) => answer(job), dispose: () => undefined } });

async function start(url = '/') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
      { provide: CHROME_RUNTIME, useValue: null },
      { provide: StatsService, useValue: { start: vi.fn(), record, enabled: () => true } },
      { provide: PDF_RUNNER, ...runner(() => ({ files: [{ pages: 2 }] })) },
      { provide: JSON_RUNNER, ...runner((j) => ({ text: j.text, inputBytes: 1, outputBytes: 1 })) },
      { provide: CSV_RUNNER, ...runner(parseCsv) },
      { provide: SHEET_RUNNER, ...runner((j) => (j.op === 'open' ? { op: 'opened', kind: 'xlsx', active: 0, truncated: null, sheets: [{ index: 0, name: 'One', hidden: false }], preview: csvPreview } : { op: 'released' })) },
      { provide: ARCHIVE_RUNNER, ...runner((j) => (j.op === 'list' ? { op: 'list', listing: { kind: 'zip', totalSize: 1, entries: [{ id: 0, path: 'in.txt', type: 'file', size: 1 }] } } : { op: 'released' })) },
      { provide: QUERY_RUNNER, ...runner(() => ({ text: '', count: 0 })) },
      { provide: SQLITE_RUNNER, ...runner(() => ({ op: 'opened', size: 10, dirty: false, schema: { objects: [], indexes: [], triggers: [], truncated: false } })) },
    ],
  });
  const f = TestBed.createComponent(App);
  const el = f.nativeElement as HTMLElement;
  document.body.append(el);
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  await f.whenStable();
  const main = () => el.querySelector<HTMLElement>('main')!;
  const pressed = () => Array.from(main().querySelectorAll('[aria-pressed=true]'), (b) => b.textContent!.trim());
  /** Everything a person can read on the page: its text, and what stands in the fields. */
  const seen = () => main().textContent + Array.from(main().querySelectorAll<HTMLTextAreaElement>('textarea, input'), (x) => x.value).join(' ') + (main().querySelector('.cm-content')?.textContent ?? '');
  const send = async (a: FileAction, files: File[]) => {
    if (a.text) TestBed.inject(Handoff).send(await files[0].text(), { tool: a.tool, label: a.label, mode: a.mode });
    else {
      TestBed.inject(FileHandoff).hold(files);
      TestBed.inject(FileHandoff).send(a.tool, a.mode);
    }
  };
  const until = (check: () => void) => vi.waitFor(async () => { await f.whenStable(); check(); }, { timeout: 8000, interval: 20 });
  return { f, el, router, main, pressed, seen, send, until, page: (tag: string) => f.debugElement.query(By.css(tag)).componentInstance };
}

const TEXT = 'handed over 4711';
const file = (name: string, content: BlobPart = TEXT) => new File([content], name);
const SAMPLES: readonly [string, () => File[] | Promise<File[]>][] = [
  ['a sound', () => [file('song.mp3')]],
  ['a video', () => [file('clip.mp4')]],
  ['a GIF', () => [file('anim.gif', 'GIF89a')]],
  ['a picture', () => [file('pic.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))]],
  ['a HEIC photo', () => [file('phone.heic')]],
  ['two pictures', () => [file('one.png'), file('two.png')]],
  ['a PDF', () => [file('doc.pdf', '%PDF-1.7')]],
  ['two PDFs', () => [file('one.pdf', '%PDF-1.7'), file('two.pdf', '%PDF-1.7')]],
  ['a Word file', async () => [new File([await docx({ body: para(text('Hello')) })], 'letter.docx')]],
  ['a spreadsheet', () => [file('book.xlsx')]],
  ['a CSV file', () => [file('table.csv', `a,b\n${TEXT},2`)]],
  ['a JSON file', () => [file('data.json', `{"a":"${TEXT}"}`)]],
  ['Markdown', () => [file('notes.md')]],
  ['plain text', () => [file('notes.txt')]],
  ['subtitles', () => [file('film.srt', `1\n00:00:01,000 --> 00:00:02,000\n${TEXT}\n`)]],
  ['an SVG', () => [file('logo.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')]],
  ['a database', () => [file('base.sqlite', 'SQLite format 3\0')]],
  ['a ZIP', () => [file('all.zip', 'PK')]],
  ['Python', () => [file('run.py')]],
  ['JavaScript', () => [file('run.js')]],
  ['something unknown', () => [file('what.xyz')]],
];
/** Pages that count their files; the names stand in the list below or, for pictures, only the number is shown. */
const COUNTED: Record<string, RegExp> = { photo: /\d images?/ };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  record.mockClear();
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++n}`);
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 10, height: 10, close: () => undefined })));
  // jsdom never loads a picture.
  vi.stubGlobal('Image', class { onload?: () => void; naturalWidth = 10; naturalHeight = 10; decode = async () => undefined; set src(_: string) { setTimeout(() => this.onload?.()); } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(new Proxy({}, { get: (_, k) => (k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(4) }) : () => undefined), set: () => true }) as never);
  Element.prototype.scrollIntoView ??= () => undefined;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => {
  document.querySelectorAll('app-root, div[id^=root]').forEach((e) => e.remove());
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('every action of a file', () => {
  it.each(SAMPLES)('%s: opens the right tab with the file, also when the tool is already open', async (_name, make) => {
    const files = await make();
    const a = await start();
    for (const act of fileActions(files)) {
      for (const from of ['/', `/${act.tool}`]) {
        await a.router.navigateByUrl(from);
        await a.f.whenStable();
        const push = vi.spyOn(TestBed.inject(Location), 'go');
        await a.send(act, files);
        await a.until(() => {
          expect(a.router.url, act.id).toBe(`/${act.tool}`);
          const names = act.text ? [TEXT] : act.id === 'tool-svg' ? ['xmlns'] : files.map((x) => x.name);
          const seen = a.seen();
          for (const n of names) if (!COUNTED[act.tool]?.test(seen)) expect(seen, `${act.id} from ${from}`).toContain(n);
          if (act.mode && act.tool in TABS) expect(a.pressed(), act.id).toContain((TABS[act.tool as TabTool] as Record<string, string>)[act.mode!]);
          expect(a.main().querySelector('app-file-drop [role=alert]')?.textContent, act.id).toBeUndefined();
        });
        if (from !== '/') expect(push, `${act.id}: no new history entry`).not.toHaveBeenCalled();
        push.mockRestore();
        expect(TestBed.inject(FileHandoff).take(act.tool), act.id).toBeNull();
      }
    }
    expect(JSON.stringify([record.mock.calls, { ...localStorage }, { ...sessionStorage }, location.href])).not.toMatch(new RegExp(files[0].name.replace('.', '\\.')));
  }, 60_000);

  it.each(['constructor', '__proto__', 'nope', ''])('ignores the tab name "%s"', async (mode) => {
    const a = await start();
    await a.send({ id: 'x', tool: 'pdf', mode, label: '', text: false }, [file('doc.pdf', '%PDF-1.7')]);
    await a.until(() => { expect(a.seen()).toContain('doc.pdf'); expect(a.pressed()).toContain('Merge'); });
  });
});

describe('unsaved changes', () => {
  it.each([
    ['csv', 'app-csv-page', 'table.csv', 'a,b\n1,2'],
    ['sqlite', 'app-sqlite-page', 'base.sqlite', 'SQLite format 3\0'],
  ])('%s asks first; "no" forgets the file and changes nothing, "yes" opens it', async (tool, tag, name, content) => {
    const a = await start(`/${tool}`);
    const page = a.page(tag);
    vi.spyOn(page, 'canLeave').mockImplementation(() => window.confirm('?'));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const files = [file(name, content)];
    await a.send(fileActions(files)[0], files);
    await vi.waitFor(() => { expect(confirm).toHaveBeenCalledOnce(); expect(a.router.currentNavigation()).toBeNull(); });
    await a.f.whenStable();
    expect([a.router.url, a.page(tag) === page, a.seen().includes(name)]).toEqual([`/${tool}`, true, false]);
    expect(TestBed.inject(FileHandoff).take(tool)).toBeNull();
    // The same when the file is chosen on the way to the list of actions.
    await TestBed.inject(FileHandoff).choose(files);
    expect([a.router.url, TestBed.inject(FileHandoff).held()]).toEqual([`/${tool}`, []]);
    confirm.mockReturnValue(true);
    await a.send(fileActions(files)[0], files);
    await a.until(() => expect(a.seen()).toContain(name));
  });
});

describe('content from the extension, once the tool gets something else', () => {
  const button = (el: HTMLElement, name: string) => Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent!.includes(name));

  /** Text from a field of a page is in the JSON tool, and its result can be put back. */
  async function fromField() {
    const a = await start('/open');
    const arrival = TestBed.inject(ExtensionArrival);
    arrival.receive({ kind: 'text', text: '{"from":"page"}', putback: 'P'.repeat(22) }, 'abcdefghijklmnopabcdefghijklmnop');
    arrival.open({ tool: 'json' }, true);
    await a.until(() => { expect(a.router.url).toBe('/json'); expect(button(a.el, 'Put result back')).toBeDefined(); });
    return { ...a, arrival };
  }
  const gone = (a: Awaited<ReturnType<typeof fromField>>, text: string) => a.until(() => {
    expect(a.router.url).toBe('/json');
    expect(a.router.currentNavigation()).toBeNull();
    expect(a.seen()).toContain(text);
    expect(a.arrival.held()).toBeNull();
    expect(button(a.el, 'Put result back')).toBeUndefined();
  });

  it('is forgotten when a file goes to the same tool, and the file arrives', async () => {
    const a = await fromField();
    await TestBed.inject(FileHandoff).choose([file('private.json', '{"private":4711}')]);
    await a.until(() => expect(button(a.main(), 'JSON formatter')).toBeDefined());
    button(a.main(), 'JSON formatter')!.click();
    await gone(a, 'private');
  });

  it('is forgotten when Help puts its example in, and the example arrives', async () => {
    const a = await fromField();
    const before = a.page('app-json-page');
    a.main().querySelector<HTMLButtonElement>('app-help-button button.open')!.click();
    await a.until(() => expect(button(a.el, 'Use this example')).toBeDefined());
    button(a.el, 'Use this example')!.click();
    await a.until(() => expect(a.page('app-json-page')).not.toBe(before));
    await gone(a, '"');
    expect(a.seen()).not.toContain('"page"');
  });

  it('is forgotten when new text is shared', async () => {
    const a = await fromField();
    await a.router.navigateByUrl('/open?text=%7B%22shared%22%3A1%7D');
    await a.until(() => { expect(a.arrival.held()).toBeNull(); expect(button(a.main(), 'JSON formatter')).toBeDefined(); });
    button(a.main(), 'JSON formatter')!.click();
    await gone(a, 'shared');
  });

  it('stays when the person only chose another tab for it, or did not leave after all', async () => {
    const a = await fromField();
    a.arrival.open({ tool: 'json' });
    await a.until(() => { expect(a.router.currentNavigation()).toBeNull(); expect(a.seen()).toContain('page'); expect(button(a.el, 'Put result back')).toBeDefined(); });
    vi.spyOn(a.router, 'navigate').mockResolvedValueOnce(false);
    await TestBed.inject(FileHandoff).choose([file('private.json')]);
    expect(a.arrival.held()).not.toBeNull();
  });
});
