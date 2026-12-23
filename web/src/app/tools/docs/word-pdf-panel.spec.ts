import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DICTS } from '../../core/i18n/test-dicts';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import type { WordPdfJob, WordPdfResult } from './docx-pdf';
import { DocsPage } from './docs-page';
import { NOTE_TEXTS, WordPdfPanel } from './word-pdf-panel';
import { WORD_PDF_RUNNER } from './word-pdf-runner';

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
  const pick = async (file: File) => {
    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await f.whenStable();
  };
  const click = async (text: string) => { Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === text)!.click(); await f.whenStable(); };
  return { f, el, pick, click, text: () => el.textContent!.replace(/\s+/g, ' ') };
}

describe('Word to PDF tab', () => {
  it('says that the pages will differ before anything is converted, and offers no button without a file', async () => {
    const p = await open();
    expect(p.text()).toContain('will not look exactly like in Word');
    expect(p.el.querySelector('button')).toBeNull();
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
  it('explains errors in plain words and refuses other files', async () => {
    const p = await open();
    const alert = () => p.el.querySelector('[role=alert]')!.textContent;
    await p.pick(docxFile('old.doc'));
    expect(alert()).toMatch(/^old\.doc was not opened\. .*Older \.doc files are not supported/);
    expect(alert()).not.toContain('still selected');
    await p.pick(docxFile());
    expect(p.el.querySelector('[role=alert]')).toBeNull();
    await p.pick(docxFile('old.doc'));
    expect(alert()).toMatch(/^old\.doc was not opened\. .* My letter\.docx is still selected\.$/);
    expect(p.el.querySelector('.name')!.textContent).toContain('My letter.docx');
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
  it('keeps the PDF while another tab is shown, and starts with the file of the first tab', async () => {
    run.mockResolvedValue(result());
    const f = TestBed.createComponent(DocsPage);
    const el = f.nativeElement as HTMLElement;
    const tab = async (i: number) => { el.querySelectorAll<HTMLButtonElement>('.head button')[i].click(); await f.whenStable(); };
    await f.whenStable();
    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [docxFile('shared.docx')], configurable: true });
    input.dispatchEvent(new Event('change'));
    await f.whenStable();
    expect(el.querySelector('app-word-pdf-panel')).toBeNull();
    await tab(1);
    const panel = el.querySelector<HTMLElement>('app-word-pdf-panel')!;
    expect(panel.textContent).toContain('shared.docx');
    Array.from(panel.querySelectorAll('button')).find((b) => b.textContent!.trim() === 'Make PDF')!.click();
    await f.whenStable();
    expect(panel.querySelector('a[download]')).not.toBeNull();
    await tab(2);
    expect(panel.hidden).toBe(true);
    await tab(1);
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('a[download]')).not.toBeNull();
  });
  it('uses the same file in both Word tabs, every time, and drops the PDF of the old one', async () => {
    run.mockResolvedValue(result());
    const f = TestBed.createComponent(DocsPage);
    const el = f.nativeElement as HTMLElement;
    const tab = async (i: number) => { el.querySelectorAll<HTMLButtonElement>('.head button')[i].click(); await f.whenStable(); };
    const pick = async (root: ParentNode, name: string) => {
      const input = root.querySelector<HTMLInputElement>('.drop input[type=file]')!;
      Object.defineProperty(input, 'files', { value: [docxFile(name)], configurable: true });
      input.dispatchEvent(new Event('change'));
      await f.whenStable();
    };
    const name = (root: ParentNode) => root.querySelector('.drop .name')?.textContent;
    await f.whenStable();
    await pick(el, 'one.docx');
    await tab(1);
    const panel = el.querySelector<HTMLElement>('app-word-pdf-panel')!;
    expect(name(panel)).toContain('one.docx');
    Array.from(panel.querySelectorAll('button')).find((b) => b.textContent!.trim() === 'Make PDF')!.click();
    await f.whenStable();
    expect(panel.querySelector('a[download]')).not.toBeNull();
    await tab(0);
    const drop = () => el.querySelector<HTMLElement>(':scope > .drop')!;
    const second = drop().querySelector<HTMLInputElement>('input')!;
    Object.defineProperty(second, 'files', { value: [docxFile('two.docx')], configurable: true });
    second.dispatchEvent(new Event('change'));
    await f.whenStable();
    await tab(1);
    expect(name(panel)).toContain('two.docx');
    expect(panel.querySelector('a[download]')).toBeNull();
    await pick(panel, 'three.docx');
    await tab(0);
    expect(drop().querySelector('.name')!.textContent).toContain('three.docx');
    expect(drop().querySelector('input')!.hidden).toBe(false);
  });
});
