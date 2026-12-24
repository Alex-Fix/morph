import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DICTS } from '../../core/i18n/test-dicts';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { dropFiles, pickFiles, zoneError, zoneName, zoneSaid } from '../../shared/file-drop.testing';
import type { WordPdfJob, WordPdfResult } from './docx-pdf';
import { docx, para, text } from './docx-fixture';
import { DocsPage } from './docs-page';
import { NOTE_TEXTS, WordPdfPanel } from './word-pdf-panel';
import { WORD_PDF_RUNNER } from './word-pdf-runner';

// Outside a browser the package resolves to its Node build, which does not take the page's array buffer.
vi.mock('mammoth', () => {
  const api = { images: { imgElement: () => undefined }, convertToHtml: async () => ({ value: '<p>Hello</p>', messages: [] }), extractRawText: async () => ({ value: 'Hello' }) };
  return { ...api, default: api };
});

const run = vi.fn<(job: WordPdfJob, o?: RunOptions) => Promise<WordPdfResult>>();
const record = vi.fn(async () => undefined);
let urls: Set<string>;

const result = (o: Partial<WordPdfResult> = {}): WordPdfResult => ({ bytes: new Uint8Array(2048), pages: 3, replaced: 0, examples: [], missingPictures: 0, notes: [], ...o });
const docxFile = (name = 'My letter.docx') => new File(['abc'], name);

beforeEach(() => {
  run.mockReset();
  record.mockClear();
  urls = new Set();
  let n = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => { const u = `blob:x/${++n}`; urls.add(u); return u; });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => void urls.delete(u));
  TestBed.configureTestingModule({ providers: [{ provide: WORD_PDF_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record } }] });
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  const f = TestBed.createComponent(WordPdfPanel);
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  const pick = async (file: File) => { f.componentRef.setInput('file', file); await f.whenStable(); };
  const click = async (text: string) => { Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === text)!.click(); await f.whenStable(); };
  return { f, el, pick, click, text: () => el.textContent!.replace(/\s+/g, ' ') };
}

describe('Word to PDF tab', () => {
  it('says that the pages will differ before anything is converted, and offers no button without a file', async () => {
    const p = await open();
    expect(p.el.querySelector('button')).toBeNull();
    await p.pick(docxFile());
    expect(p.text()).toContain('will not look exactly like in Word');
    expect(run).not.toHaveBeenCalled();
  });
  it('makes the PDF with the chosen options and lists what is different', async () => {
    run.mockResolvedValue(result({ missingPictures: 2, notes: ['headers', 'changes'], replaced: 1, examples: ['漢'] }));
    const p = await open();
    await p.pick(docxFile());
    const [page, font] = p.el.querySelectorAll('select');
    page.value = 'letter';
    page.dispatchEvent(new Event('change'));
    font.value = 'serif';
    font.dispatchEvent(new Event('change'));
    await p.click('Make PDF');
    expect(run.mock.calls[0][0]).toMatchObject({ page: 'letter', family: 'serif', pageNumbers: true });
    expect(run.mock.calls[0][0].fontsUrl).toMatch(/^http.*\/fonts\/liberation-2\.1\.5\/$/);
    const link = p.el.querySelector<HTMLAnchorElement>('a[download]')!;
    expect(link.download).toBe('My letter.pdf');
    expect(p.text()).toContain('3 pages · 2 KB');
    expect(Array.from(p.el.querySelectorAll('li'), (l) => l.textContent)).toEqual(['2 pictures could not be included.', NOTE_TEXTS.headers, NOTE_TEXTS.changes, '1 character (漢) is not in the font and is shown as "?".']);
    expect(document.activeElement === document.body || p.el.contains(document.activeElement)).toBe(true);
  });
  it('drops the PDF when an option or the file changes, and when the page is left', async () => {
    run.mockResolvedValue(result());
    const p = await open();
    await p.pick(docxFile());
    await p.click('Make PDF');
    expect(urls.size).toBe(1);
    p.el.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await p.f.whenStable();
    expect(p.el.querySelector('a[download]')).toBeNull();
    expect(urls.size).toBe(0);
    await p.click('Make PDF');
    expect(run.mock.calls[1][0].pageNumbers).toBe(false);
    await p.pick(docxFile('b.docx'));
    expect(urls.size).toBe(0);
    await p.click('Make PDF');
    p.f.destroy();
    expect(urls.size).toBe(0);
  });
  it('can be cancelled and works again afterwards', async () => {
    run.mockImplementationOnce((_, o) => new Promise((_ok, no) => o!.signal!.addEventListener('abort', () => no(new ToolAbortedError()))));
    const p = await open();
    await p.pick(docxFile());
    await p.click('Make PDF');
    expect(p.text()).toContain('Reading the document…');
    expect(p.el.querySelectorAll('[role=status]:not([data-result-status])')).toHaveLength(1);
    expect(p.text().match(/Reading the document…/g)).toHaveLength(1);
    const step = async (n: number) => { run.mock.calls[0][1]!.onProgress!(n); await p.f.whenStable(); return p.el.querySelector('[role=status]:not([data-result-status])')!.textContent; };
    expect(await step(0.3)).toBe('Reading the document…');
    expect(await step(0.5)).toBe('Making PDF…');
    expect(p.el.querySelector<HTMLSelectElement>('select')!.disabled).toBe(true);
    await p.click('Cancel');
    expect(p.el.querySelector('[role=alert]')).toBeNull();
    expect(record).not.toHaveBeenCalled();
    run.mockResolvedValue(result({ pages: 1 }));
    await p.click('Make PDF');
    expect(p.text()).toContain('1 page ·');
  });
  it('explains errors in plain words', async () => {
    const p = await open();
    const alert = () => p.el.querySelector('[role=alert]')!.textContent;
    await p.pick(docxFile());
    run.mockRejectedValueOnce(new ToolError('This document is too long for one PDF.', 'too_large'));
    await p.click('Make PDF');
    expect(alert()).toBe('This document is too long for one PDF.');
    run.mockRejectedValueOnce(new ToolError('Cannot read "secret"', 'unexpected'));
    await p.click('Make PDF');
    expect(alert()).toBe('This document could not be turned into a PDF.');
  });
  it('reports the kind and the size of the file only', async () => {
    run.mockResolvedValue(result({ examples: ['漢'], replaced: 1 }));
    const p = await open();
    await p.pick(docxFile('Secret name.docx'));
    await p.click('Make PDF');
    expect(record.mock.calls).toEqual([[{ tool: 'docs', converter: 'docx-to-pdf', inputExt: 'docx', outputExt: 'pdf', sizeBytes: 3 }]]);
  });
  it('has every text in every language', () => {
    const texts = [...Object.values(NOTE_TEXTS), 'This document could not be turned into a PDF.', 'This would be more than 500 pages. Try a shorter document.', 'This document is too long for one PDF.', 'There is no text or picture in this document.', 'The fonts for the PDF could not be loaded. Connect to the internet once; they are saved for next time.', 'The tool stopped unexpectedly.'];
    for (const [code, d] of Object.entries(DICTS)) if (code !== 'en') for (const t of texts) expect(d![t], `${code}: ${t}`).toBeTruthy();
  });
});

describe('Word page', () => {
  const word = async (name: string) => new File([await docx({ body: para(text('Hello')) })], name);
  async function openPage() {
    const f = TestBed.createComponent(DocsPage);
    const el = f.nativeElement as HTMLElement;
    const settle = async () => { await new Promise((r) => setTimeout(r, 10)); await f.whenStable(); };
    await settle();
    return {
      f, el, settle,
      tab: async (i: number) => { el.querySelectorAll<HTMLButtonElement>('.head button')[i].click(); await settle(); },
      pick: async (file: File) => { pickFiles(el, file); await vi.waitFor(async () => { await settle(); expect(zoneSaid(el)).not.toBe('Opening…'); }); },
      panel: () => el.querySelector<HTMLElement>('app-word-pdf-panel')!,
      make: async () => { Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === 'Make PDF')!.click(); await settle(); },
    };
  }

  it('keeps the PDF while another tab is shown, and drops it when another file opens', async () => {
    run.mockResolvedValue(result());
    const p = await openPage();
    await p.tab(1);
    await p.pick(await word('one.docx'));
    expect([zoneName(p.el), zoneError(p.el)]).toEqual(['one.docx', undefined]);
    await p.make();
    expect(p.panel().querySelector('a[download]')).not.toBeNull();
    await p.tab(2);
    expect(p.panel().hidden).toBe(true);
    expect(p.el.querySelector('app-file-drop')).toBeNull();
    await p.tab(1);
    expect(p.panel().hidden).toBe(false);
    expect(p.panel().querySelector('a[download]')).not.toBeNull();
    await p.pick(await word('two.docx'));
    expect(zoneName(p.el)).toBe('two.docx');
    expect(p.panel().querySelector('a[download]')).toBeNull();
  });

  it('keeps the file and its PDF when another one is refused, and says why', async () => {
    run.mockResolvedValue(result());
    const p = await openPage();
    await p.tab(1);
    await p.pick(await word('one.docx'));
    await p.make();
    const reasons: [File, string][] = [
      [await word('old.doc'), 'Choose a .docx file. Older .doc files are not supported; save it as .docx first.'],
      [new File([], 'empty.docx'), 'That file is empty.'],
      [new File(['text'], 'renamed.docx'), 'This is not a readable .docx file. Older .doc files are not supported; save it as .docx first.'],
    ];
    for (const [file, reason] of reasons) {
      expect(dropFiles(document.body, file)).toBe(true);
      await p.settle();
      expect(zoneError(p.el)).toBe(`“${file.name}” was not opened. ${reason} “one.docx” is still open.`);
      expect(zoneName(p.el)).toBe('one.docx');
      expect(p.panel().querySelector('a[download]')).not.toBeNull();
    }
  });

  it('ignores a dropped file while the PDF is made', async () => {
    run.mockImplementationOnce((_, o) => new Promise((_ok, no) => o!.signal!.addEventListener('abort', () => no(new ToolAbortedError()))));
    const p = await openPage();
    await p.tab(1);
    await p.pick(await word('one.docx'));
    await p.make();
    expect(dropFiles(document.body, await word('two.docx'))).toBe(true);
    await p.settle();
    expect(zoneName(p.el)).toBe('one.docx');
    expect(p.panel().querySelector('progress')).not.toBeNull();
  });
});
