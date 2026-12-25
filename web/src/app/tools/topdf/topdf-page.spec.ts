import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pickFiles, zoneError, zoneSaid } from '../../shared/file-drop.testing';
import { DICTS } from '../../core/i18n/test-dicts';
import { StatsService } from '../../core/stats/stats.service';
import { RunOptions, ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import type { PdfJob, PdfResult } from './render-pdf';
import { ToPdfPage } from './topdf-page';
import { TOPDF_RUNNER } from './topdf-runner';

const run = vi.fn<(job: PdfJob, o?: RunOptions) => Promise<PdfResult>>();
const record = vi.fn(async () => undefined);
const result = (o: Partial<PdfResult> = {}): PdfResult => ({ bytes: new Uint8Array(2048), pages: 3, replaced: 0, examples: [], rtl: false, ...o });
const NO_FONTS = 'The fonts for the PDF could not be loaded. Connect to the internet once; they are saved for next time.';

beforeEach(() => {
  run.mockReset();
  record.mockClear();
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x/1');
  vi.spyOn(URL, 'revokeObjectURL').mockReturnValue();
  TestBed.configureTestingModule({ providers: [{ provide: TOPDF_RUNNER, useValue: { run } }, { provide: StatsService, useValue: { record } }] });
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  const f = TestBed.createComponent(ToPdfPage);
  document.body.append(f.nativeElement);
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  const button = (text: string) => Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === text);
  const click = async (text: string) => { button(text)!.click(); await f.whenStable(); };
  const type = async (text: string) => { const t = el.querySelector('textarea')!; t.value = text; t.dispatchEvent(new Event('input')); await f.whenStable(); };
  return { f, el, button, click, type, alert: () => el.querySelector('[role=alert]')?.textContent, text: () => el.textContent!.replace(/\s+/g, ' ') };
}
/** A job that runs until it is stopped. */
const endless = () => run.mockImplementationOnce((_, o) => new Promise((_ok, no) => o!.signal!.addEventListener('abort', () => no(new ToolAbortedError()))));

describe('Text to PDF page', () => {
  it('sends the text with the options and our own font folder, and shows the PDF', async () => {
    run.mockResolvedValue(result({ replaced: 2, examples: ['漢', '🙂'], rtl: true }));
    const p = await open();
    await p.type('Łódź');
    await p.click('Make PDF');
    expect(run.mock.calls[0][0]).toMatchObject({ text: 'Łódź', source: 'markdown', family: 'sans', size: 11, page: 'a4', pageNumbers: true });
    expect(run.mock.calls[0][0].fontsUrl).toMatch(/^http.*\/fonts\/liberation-2\.1\.5\/$/);
    expect(p.text()).toContain('3 pages · 2');
    expect(p.text()).toContain('2 characters (漢 🙂) are not in the font and are shown as "?".');
    expect(p.text()).toContain('Text that runs from right to left');
    const described = p.el.querySelector('[data-result-area]')!.getAttribute('aria-describedby')!.split(' ');
    expect(described).toEqual(['topdf-result', 'topdf-replaced', 'topdf-rtl']);
    expect(Array.from(p.el.querySelectorAll('.warn'), (e) => e.id)).toEqual(['topdf-replaced', 'topdf-rtl']);
    for (const id of described) expect(p.el.querySelector(`#${id}`)).not.toBeNull();
    expect(record.mock.calls).toEqual([[{ tool: 'topdf', converter: 'markdown-to-pdf', inputExt: 'md', outputExt: 'pdf', sizeBytes: 4 }]]);
    p.f.destroy();
  });
  it('can be cancelled, with the focus back on the button, and works again', async () => {
    endless();
    const p = await open();
    await p.click('Make PDF');
    expect(p.button('Making PDF…')!.getAttribute('aria-disabled')).toBe('true');
    await p.click('Cancel');
    expect(p.button('Cancel')).toBeUndefined();
    expect(p.alert()).toBeUndefined();
    expect(document.activeElement).toBe(p.button('Make PDF'));
    expect(record).not.toHaveBeenCalled();
    run.mockResolvedValue(result({ pages: 1 }));
    await p.click('Make PDF');
    expect(p.text()).toContain('1 page ·');
    p.f.destroy();
  });
  it('keeps the focus on the button while it works and after an error', async () => {
    let fail = (_: Error) => {};
    run.mockImplementationOnce(() => new Promise((_, no) => (fail = no)));
    const p = await open();
    const button = p.button('Make PDF')!;
    button.focus();
    await p.click('Make PDF');
    expect(document.activeElement).toBe(button);
    button.click();
    expect(run).toHaveBeenCalledTimes(1);
    fail(new ToolError(NO_FONTS, 'assets'));
    await vi.waitFor(() => expect(p.alert()).toBe(NO_FONTS));
    expect(document.activeElement).toBe(button);
    p.f.destroy();
  });
  it('stops the job when the text changes or the page is left', async () => {
    const p = await open();
    endless();
    await p.click('Make PDF');
    await p.type('other');
    expect(run.mock.calls[0][1]!.signal!.aborted).toBe(true);
    expect(p.button('Make PDF')!.hasAttribute('aria-disabled')).toBe(false);
    endless();
    await p.click('Make PDF');
    p.f.destroy();
    expect(run.mock.calls[1][1]!.signal!.aborted).toBe(true);
  });
  it('starts one job when Make PDF is pressed again while it runs', async () => {
    endless();
    const p = await open();
    const button = p.button('Make PDF')!;
    button.click();
    button.click();
    await p.f.whenStable();
    expect(run).toHaveBeenCalledTimes(1);
    p.f.destroy();
  });
  it('refuses a file that is too large or not text, and keeps the text, the settings and the finished PDF', async () => {
    run.mockResolvedValue(result());
    const p = await open();
    await p.type('mine');
    await p.click('Plain text');
    await p.click('Make PDF');
    for (const [file, message] of [
      [new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.md'), '“big.md” was not opened. This file is too large (limit 2 MB).'],
      [new File([new Uint8Array(100)], 'zeros.md'), '“zeros.md” was not opened. That file does not look like text. Choose a UTF-8 text file instead.'],
    ] as const) {
      pickFiles(p.el, file);
      await vi.waitFor(() => expect(zoneError(p.el)).toBe(message));
    }
    expect(p.el.querySelector('textarea')!.value).toBe('mine');
    expect(p.button('Plain text')!.getAttribute('aria-pressed')).toBe('true');
    expect(p.text()).toContain('3 pages');
    expect(run).toHaveBeenCalledTimes(1);
    await p.type('mine too');
    expect(zoneError(p.el)).toBeUndefined();
    p.f.destroy();
  });
  it('asks before a file replaces changed text, but not for the example or an opened file', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const p = await open();
    const value = () => p.el.querySelector('textarea')!.value;
    pickFiles(p.el, new File(['one\r\ntwo'], 'a.txt'));
    await vi.waitFor(() => expect(value()).toBe('one\ntwo'));
    expect(p.button('Plain text')!.getAttribute('aria-pressed')).toBe('true');
    pickFiles(p.el, new File(['# B'], 'b.md'));
    await vi.waitFor(() => expect(value()).toBe('# B'));
    expect(confirm).not.toHaveBeenCalled();
    await p.type('mine');
    pickFiles(p.el, new File([new Uint8Array(9)], 'bad.txt'));
    await vi.waitFor(() => expect(zoneError(p.el)).toContain('bad.txt'));
    expect(confirm).not.toHaveBeenCalled();
    pickFiles(p.el, new File(['new'], 'c.txt'));
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith('You changed the text. Replace it with “c.txt”?'));
    await p.f.whenStable();
    expect([value(), p.button('Markdown')!.getAttribute('aria-pressed')]).toEqual(['mine', 'true']);
    expect(zoneSaid(p.el)).not.toContain('c.txt');
    confirm.mockReturnValue(true);
    pickFiles(p.el, new File(['new'], 'c.txt'));
    await vi.waitFor(() => expect(value()).toBe('new'));
    p.f.destroy();
  });
  it('explains errors in plain words and never shows the messages of the libraries', async () => {
    const p = await open();
    run.mockRejectedValueOnce(new ToolError(NO_FONTS, 'assets'));
    await p.click('Make PDF');
    expect(p.alert()).toBe(NO_FONTS);
    expect(record).not.toHaveBeenCalled();
    run.mockRejectedValueOnce(new ToolError('cannot encode "secret"', 'unexpected'));
    await p.click('Make PDF');
    expect(p.alert()).toBe('Could not make this PDF.');
    expect(record).toHaveBeenCalledTimes(1);
    p.f.destroy();
  });
  it('shows its own words and counts the failure when the worker did not load, and works on the next try', async () => {
    const p = await open();
    const failure = new ToolError('The tool stopped unexpectedly.', 'load_failed');
    run.mockRejectedValueOnce(failure);
    await p.click('Make PDF');
    expect(p.alert()).toBe('Could not make this PDF.');
    expect(record.mock.calls).toEqual([[expect.objectContaining({ tool: 'topdf', error: failure })]]);
    run.mockResolvedValue(result({ pages: 1 }));
    await p.click('Make PDF');
    expect(p.alert()).toBeUndefined();
    expect(p.text()).toContain('1 page ·');
    p.f.destroy();
  });
  it('has the messages that reach the page through a variable in every language', () => {
    for (const [code, d] of Object.entries(DICTS)) if (code !== 'en') for (const t of [NO_FONTS, 'Could not make this PDF.', 'This would be more than 500 pages. Try less text.']) expect(d![t], `${code}: ${t}`).toBeTruthy();
  });
});
