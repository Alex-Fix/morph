import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../../core/files/file-handoff';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { dropFiles, pickFiles, zoneError, zoneName, zoneSaid } from '../../shared/file-drop.testing';
import { PdfPage } from './pdf-page';
import { PDF_RUNNER } from './pdf-runner';

describe('PdfPage result', () => {
  let f: ReturnType<typeof TestBed.createComponent<PdfPage>>;
  let el: HTMLElement;
  const run = vi.fn();
  const settle = async () => { await new Promise((r) => setTimeout(r, 20)); await f.whenStable(); };
  const merge = async () => {
    const b = [...el.querySelectorAll<HTMLButtonElement>('button.primary')].at(-1)!;
    b.focus();
    b.click();
    await settle();
  };

  beforeEach(async () => {
    run.mockReset().mockResolvedValue({ files: [{ bytes: new Uint8Array(3), pages: 2 }] });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: PDF_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record: async () => undefined } }] });
    const pdf = (name: string) => new File(['%PDF-'], name, { type: 'application/pdf' });
    TestBed.overrideProvider(FileHandoff, { useValue: { takeWithMode: () => ({ files: [pdf('a.pdf'), pdf('b.pdf')] }) } });
    f = TestBed.createComponent(PdfPage);
    el = f.nativeElement;
    document.body.append(el);
    await settle();
  });
  afterEach(() => { el.remove(); vi.restoreAllMocks(); });

  it('moves the focus to the merged PDF', async () => {
    await merge();
    const area = el.querySelector<HTMLElement>('[data-result-area]')!;
    expect(area.querySelector('a[download]')).not.toBeNull();
    expect(document.activeElement).toBe(area);
  });

  it('moves the focus to the compressed PDF and describes it', async () => {
    (f.componentInstance as any).setMode('compress');
    (f.componentInstance as any).splitSource.set({ key: 9, file: new File(['%PDF-'], 'a.pdf'), pages: 2 });
    await settle();
    await merge(); // the last main button is now Compress PDF
    expect(run.mock.calls.at(-1)![0]).toMatchObject({ op: 'compress' });
    const area = el.querySelector<HTMLElement>('[data-result-area]')!;
    expect(document.activeElement).toBe(area);
    const text = area.getAttribute('aria-describedby')!.split(' ').map((id) => el.querySelector(`#${id}`)!.textContent).join(' ');
    expect(text).toContain('Your PDF is ready');
    expect(text).toContain('2 pages');
  });

  it('offers the ZIP of the page images above the pictures', async () => {
    const page = f.componentInstance as any;
    page.setMode('text');
    page.images.set([{ page: 1, name: 'page-1.png', url: 'blob:x', blob: new Blob() }]);
    await settle();
    const zip = [...el.querySelectorAll('button')].find((b) => b.textContent!.includes('.zip'))!;
    expect(zip.compareDocumentPosition(el.querySelector('.thumbs')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the error and no result when merging fails', async () => {
    run.mockRejectedValue(new ToolError('Broken.'));
    await merge();
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Broken.');
    expect(el.querySelector('[data-result-area]')).toBeNull();
  });
});

describe('PdfPage files', () => {
  let f: ReturnType<typeof TestBed.createComponent<PdfPage>>;
  let el: HTMLElement;
  let page: any;
  const run = vi.fn();
  const record = vi.fn(async (_: object) => undefined);
  const settle = async () => { await new Promise((r) => setTimeout(r, 20)); await f.whenStable(); };
  const pdf = (name: string) => new File(['%PDF-'], name, { type: 'application/pdf' });
  const list = () => [...el.querySelectorAll('.list .name')].map((n) => n.textContent);
  const pages = (n: number) => ({ files: [{ bytes: new Uint8Array(3), pages: n }] });

  beforeEach(async () => {
    record.mockClear();
    run.mockReset().mockImplementation(async (job: { op: string; file?: File }) => {
      if (job.op === 'inspect' && job.file!.name.includes('damaged')) throw new ToolError('Could not read this PDF.');
      return pages(job.op === 'inspect' && job.file!.name.includes('long') ? 999 : 2);
    });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: PDF_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record } }] });
    f = TestBed.createComponent(PdfPage);
    page = f.componentInstance;
    // Previews need a real PDF and a canvas.
    vi.spyOn(page.tool, 'thumbnails').mockResolvedValue(undefined);
    el = f.nativeElement;
    document.body.append(el);
    await settle();
  });
  afterEach(() => { el.remove(); vi.restoreAllMocks(); });

  it('adds the good PDFs to the list and names the bad ones', async () => {
    dropFiles(document.body, pdf('a.pdf'), new File(['x'], 'b.txt'), pdf('damaged.pdf'), pdf('c.pdf'));
    await settle();
    expect(list()).toEqual(['a.pdf', 'c.pdf']);
    expect(zoneError(el)!.split('\n')).toEqual(['“b.txt” was not opened. Only PDF files are supported.', '“damaged.pdf” was not opened. Could not read this PDF.']);
    expect(zoneName(el)).toBe('2 files');
    // Once for the eye; the other one is the hidden line for screen readers.
    expect([...el.querySelectorAll('p, span')].filter((x) => x.textContent!.includes('2 files') && !x.matches('.sr-only'))).toHaveLength(1);
  });

  it('says inside the empty zone what happens to the files', async () => {
    const hint = () => el.querySelector('.zone > .note')!.textContent;
    expect(hint()).toContain('Choose two or more PDFs.');
    page.setMode('split');
    await settle();
    expect(hint()).toContain('The PDF is opened on this device.');
  });

  it('adds a second choice to the first while that is still tried out, and keeps the focus after Remove', async () => {
    dropFiles(document.body, pdf('a.pdf'), pdf('b.pdf'));
    dropFiles(document.body, pdf('c.pdf'));
    await settle();
    expect(list()).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
    const remove = el.querySelector<HTMLButtonElement>('.list li:last-child .icon:last-child')!;
    remove.focus();
    remove.click();
    await settle();
    expect(list()).toEqual(['a.pdf', 'b.pdf']);
    expect(document.activeElement).toBe(el.querySelector('input[type=file]'));
  });

  it('keeps the open PDF, its settings and its result after a bad one, and starts afresh with a good one', async () => {
    page.setMode('split');
    await settle();
    pickFiles(el, pdf('a.pdf'));
    await settle();
    expect([zoneName(el), zoneSaid(el)]).toEqual(['a.pdf', '“a.pdf” opened.']);
    page.setRanges('1');
    await page.split();
    await settle();
    for (const bad of [new File(['x'], 'b.txt'), new File([], 'empty.pdf'), pdf('damaged.pdf')]) {
      dropFiles(document.body, bad);
      await settle();
      expect(zoneError(el)).toMatch(new RegExp(`^“${bad.name}” was not opened\\..*“a.pdf” is still open\\.$`));
      expect(el.querySelector('a[download]')).not.toBeNull();
      expect(page.rangeText()).toBe('1');
    }
    dropFiles(document.body, pdf('c.pdf'));
    await settle();
    expect([zoneName(el), zoneError(el), el.querySelector('a[download]'), page.rangeText()]).toEqual(['c.pdf', undefined, null, '']);
  });

  it('opens the last of two quick choices, and starts no job meanwhile', async () => {
    page.setMode('compress');
    await settle();
    pickFiles(el, pdf('a.pdf'));
    await settle();
    let first!: (v: unknown) => void;
    run.mockReturnValueOnce(new Promise((r) => { first = r; }));
    dropFiles(document.body, pdf('slow.pdf'));
    await settle();
    expect(zoneSaid(el)).toBe('Opening…');
    await page.compress();
    expect(run.mock.calls.some(([job]) => job.op === 'compress')).toBe(false);
    dropFiles(document.body, pdf('last.pdf'));
    first(pages(7));
    await settle();
    expect(zoneName(el)).toBe('last.pdf');
  });

  it('still drags page cards, and opens a file that is dropped on one', async () => {
    page.setMode('arrange');
    await settle();
    dropFiles(document.body, pdf('a.pdf'));
    await settle();
    const cards = () => [...el.querySelectorAll('.card')];
    const drag = (type: string, at: Element) => at.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { dataTransfer: { types: ['text/plain'], files: [], setData: () => undefined, effectAllowed: '', dropEffect: '' } }));
    drag('dragstart', cards()[0]);
    drag('dragover', cards()[1]);
    drag('drop', cards()[1]);
    await settle();
    expect(page.plan().map((i: { index: number }) => i.index)).toEqual([1, 0]);
    expect(zoneName(el)).toBe('a.pdf');
    drag('dragend', cards()[0]);
    document.dispatchEvent(new Event('pointerdown'));
    expect(dropFiles(cards()[0], pdf('long.pdf'))).toBe(true);
    await settle();
    expect(zoneError(el)).toContain('“long.pdf” was not opened. Arrange works with PDFs of up to');
    expect(page.plan().map((i: { index: number }) => i.index)).toEqual([1, 0]);
    dropFiles(cards()[0], pdf('b.pdf'));
    await settle();
    expect(zoneName(el)).toBe('b.pdf');
    expect(page.plan().map((i: { index: number }) => i.index)).toEqual([0, 1]);
  });

  it('finishes opening a PDF when Fill form is left meanwhile, though the two share a worker', async () => {
    // Like the real runner: stopping one job ends the worker, and the other jobs in it never answer.
    let worker = {};
    let count!: () => void;
    run.mockImplementation((job: { op: string; file?: File }, o?: { signal?: AbortSignal }) => {
      if (job.op === 'inspect' && job.file!.name === 'a.pdf') return Promise.resolve(pages(2));
      const mine = worker;
      return new Promise((ok, no) => {
        o?.signal?.addEventListener('abort', () => { worker = {}; no(new ToolAbortedError()); });
        if (job.op === 'inspect') count = () => { if (worker === mine) ok(pages(5)); };
      });
    });
    page.setMode('fill');
    await settle();
    pickFiles(el, pdf('a.pdf'));
    await settle();
    dropFiles(document.body, pdf('b.pdf'));
    await settle();
    expect(zoneSaid(el)).toBe('Opening…');
    page.setMode('compress');
    await settle();
    count();
    await settle();
    expect([zoneName(el), zoneSaid(el), page.locked()]).toEqual(['b.pdf', '“b.pdf” opened.', false]);
  });

  it('never puts a file name in the statistics', async () => {
    dropFiles(document.body, pdf('secret-a.pdf'), pdf('secret-b.pdf'), pdf('secret-damaged.pdf'));
    await settle();
    await page.merge();
    expect(record).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });
});
