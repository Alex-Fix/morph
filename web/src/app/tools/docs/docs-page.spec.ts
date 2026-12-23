import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../../core/files/file-handoff';
import { StatsService } from '../../core/stats/stats.service';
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
  const word = async () => new File([await docx({ body: para(text('Hello')) })], 'letter.docx');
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

  beforeEach(() => TestBed.configureTestingModule({ providers: [{ provide: StatsService, useValue: { record: async () => undefined } }] }));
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
    TestBed.overrideProvider(FileHandoff, { useValue: { take: () => files } });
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
});
