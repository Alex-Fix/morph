import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../../core/files/file-handoff';
import { StatsService } from '../../core/stats/stats.service';
import { dropFiles, pickFiles, zoneError, zoneName, zoneSaid } from '../../shared/file-drop.testing';
import { DocsPage } from './docs-page';
import { docx, para, text } from './docx-fixture';

// Outside a browser the package resolves to its Node build, which does not take the page's array buffer.
vi.mock('mammoth', () => {
  const api = { images: { imgElement: () => undefined }, convertToHtml: async () => ({ value: '<p>Hello</p>', messages: [] }), extractRawText: async () => ({ value: 'Hello' }) };
  return { ...api, default: api };
});

describe('Word to HTML tab', () => {
  let f: ReturnType<typeof TestBed.createComponent<DocsPage>>;
  let el: HTMLElement;
  const record = vi.fn(async (_: object) => undefined);
  const word = async (name = 'letter.docx') => new File([await docx({ body: para(text('Hello')) })], name);
  const until = async (selector: string) => {
    for (let i = 0; i < 200 && !el.querySelector(selector); i++) { await new Promise((r) => setTimeout(r, 10)); await f.whenStable(); }
    await f.whenStable();
    return el.querySelector<HTMLElement>(selector)!;
  };
  const open = async () => {
    f = TestBed.createComponent(DocsPage);
    el = f.nativeElement;
    document.body.append(el);
    await f.whenStable();
  };
  const pick = (file: File) => {
    const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.focus();
    input.dispatchEvent(new Event('change'));
  };

  beforeEach(() => record.mockClear());
  beforeEach(() => TestBed.configureTestingModule({ providers: [{ provide: StatsService, useValue: { record } }] }));
  afterEach(() => el.remove());

  it('moves the focus to the document once the chosen file is read, not when its view changes', async () => {
    await open();
    pick(await word());
    const area = await until('[data-result-area]');
    expect(area.textContent).toContain('Hello');
    expect(document.activeElement).toBe(area);
    const html = [...el.querySelectorAll('button')].find((b) => b.textContent === 'HTML')!;
    html.focus();
    html.click();
    await f.whenStable();
    expect(document.activeElement).toBe(html);
  });

  it('leaves the focus alone for a file that came with the page', async () => {
    const files = [await word()];
    TestBed.overrideProvider(FileHandoff, { useValue: { takeWithMode: () => (files && { files }) } });
    await open();
    expect(await until('[data-result-area]')).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps the focus on the file picker when the file cannot be read', async () => {
    await open();
    pick(new File(['not a document'], 'broken.docx'));
    expect(await until('[role=alert]')).not.toBeNull();
    expect(document.activeElement).toBe(el.querySelector('input[type=file]'));
  });

  const settled = async (ok: () => boolean) => {
    for (let i = 0; i < 200 && !ok(); i++) { await new Promise((r) => setTimeout(r, 10)); await f.whenStable(); }
    expect(ok()).toBe(true);
  };
  const tab = async (i: number) => { el.querySelectorAll<HTMLButtonElement>('.head button')[i].click(); await f.whenStable(); };

  it('keeps the document and its result when a damaged one is chosen', async () => {
    await open();
    pickFiles(el, new File(['PK\x03\x04 damaged'], 'secret-bad.docx'));
    await settled(() => !!zoneError(el));
    expect(zoneError(el)).toBe('“secret-bad.docx” was not opened. This is not a readable .docx file. Older .doc files are not supported; save it as .docx first.');
    expect(zoneName(el)).toBeUndefined();
    pickFiles(el, await word('secret-good.docx'));
    await until('[data-result-area]');
    expect([zoneName(el), zoneError(el), zoneSaid(el)]).toEqual(['secret-good.docx', undefined, '“secret-good.docx” opened.']);
    dropFiles(document.body, new File(['PK\x03\x04 damaged'], 'secret-bad.docx'));
    await settled(() => !!zoneError(el));
    expect(zoneError(el)).toContain('“secret-good.docx” is still open.');
    expect(el.querySelector('[data-result-area]')!.textContent).toContain('Hello');
    expect(record).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });

  it('keeps the good file when a damaged one is chosen in Word to PDF, and says why below the zone', async () => {
    await open();
    await tab(1);
    pickFiles(el, await word('good.docx'));
    await settled(() => zoneName(el) === 'good.docx');
    dropFiles(document.body, new File(['PK\x03\x04 damaged'], 'bad.docx'));
    await settled(() => !!zoneError(el));
    expect(zoneError(el)).toBe('“bad.docx” was not opened. This is not a readable .docx file. Older .doc files are not supported; save it as .docx first. “good.docx” is still open.');
    expect(zoneName(el)).toBe('good.docx');
    expect(record).not.toHaveBeenCalled(); // only opened: nothing was converted yet
  });

  it('says again why the open file cannot be read any more when Word to HTML is opened again', async () => {
    await open();
    await tab(1);
    const file = await word('gone.docx');
    const bytes = await file.arrayBuffer();
    file.arrayBuffer = vi.fn().mockResolvedValueOnce(bytes).mockResolvedValue(new ArrayBuffer(8)); // changed on the disk after it was opened
    pickFiles(el, file);
    await settled(() => zoneName(el) === 'gone.docx');
    const alert = () => [...el.querySelectorAll('[role=alert]')].map((a) => a.textContent).join();
    await tab(0);
    await settled(() => alert().includes('not a readable .docx file'));
    await tab(2);
    expect(alert()).toBe('');
    await tab(0);
    expect(alert()).toContain('not a readable .docx file');
    pickFiles(el, await word('good.docx'));
    await until('[data-result-area]');
    await tab(2);
    await tab(0);
    expect(alert()).toBe('');
  });

  it('says what each Word tab does inside the empty zone, and below it once a file is open', async () => {
    await open();
    const inside = () => el.querySelector('.zone > .note')?.textContent;
    const below = () => [...el.querySelectorAll('.hint')].map((h) => h.textContent).filter((t) => t!.includes('are kept'));
    expect([inside()!.includes('Headings, lists'), below()]).toEqual([true, []]);
    await tab(1);
    expect([inside()!.includes('The text, tables and pictures'), below()]).toEqual([true, []]);
    pickFiles(el, await word());
    await settled(() => !!zoneName(el));
    expect([inside(), below().length]).toEqual([undefined, 1]);
  });

  it('opens the last of two quick choices', async () => {
    await open();
    const [a, b] = [await word('a.docx'), await word('b.docx')];
    pickFiles(el, a);
    pickFiles(el, b);
    await until('[data-result-area]');
    expect(zoneName(el)).toBe('b.docx');
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('reads the file that was chosen in the PDF tab, also after a newer one was refused meanwhile', async () => {
    await open();
    await tab(1);
    pickFiles(el, await word('pdf.docx'));
    await settled(() => zoneName(el) === 'pdf.docx');
    expect(record).not.toHaveBeenCalled();
    await tab(0);
    pickFiles(el, new File(['x'], 'old.doc'));
    await settled(() => !!zoneError(el));
    await until('[data-result-area]');
    expect(zoneName(el)).toBe('pdf.docx');
    expect(el.querySelector('[data-result-area]')!.textContent).toContain('Hello');
  });
});
