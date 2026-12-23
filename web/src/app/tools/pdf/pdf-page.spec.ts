import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../../core/files/file-handoff';
import { StatsService } from '../../core/stats/stats.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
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
    TestBed.overrideProvider(FileHandoff, { useValue: { take: () => [pdf('a.pdf'), pdf('b.pdf')] } });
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
