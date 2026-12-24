import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../core/files/file-handoff';
import { StatsService } from '../core/stats/stats.service';
import { dropFiles, pickFiles, zoneError, zoneSaid } from '../shared/file-drop.testing';
import { CryptoPage } from './crypto/crypto-page';
import { HashPage } from './hash/hash-page';
import { JsonPage } from './json/json-page';
import { JsonToolService } from './json/json-tool.service';
import { MarkdownPage } from './markdown/markdown-page';
import { OpenapiPage } from './openapi/openapi-page';
import { SvgPage } from './svg/svg-page';
import { ToPdfPage } from './topdf/topdf-page';
import { TOPDF_RUNNER } from './topdf/topdf-runner';

const record = vi.fn(async (_: unknown) => undefined);
const svg = (id: string) => `<svg xmlns="http://www.w3.org/2000/svg"><title>${id}</title></svg>`;
const spec = (title: string) => JSON.stringify({ openapi: '3.0.0', info: { title, version: '1' }, paths: {} });
const NOT_TEXT = 'That file does not look like text. Choose a UTF-8 text file instead.';
const photo = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13])], 'secret.png');
/** A file whose reading ends when told to. */
function slow(text: string, name: string) {
  const f = new File([text], name);
  let done!: () => void;
  const wait = new Promise<void>((ok) => (done = ok));
  f.slice = () => Object.assign(new Blob([text]), { text: async () => { await wait; return text; } });
  return { f, done };
}

beforeEach(() => {
  record.mockClear();
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: StatsService, useValue: { record } }, { provide: TOPDF_RUNNER, useValue: { run: vi.fn() } }],
  });
  TestBed.overrideComponent(JsonPage, { set: { providers: [{ provide: JsonToolService, useValue: { run: async (j: { text: string }) => ({ text: j.text, inputBytes: 1, outputBytes: 1 }) } }] } });
});
const made: { destroy(): void; nativeElement: HTMLElement }[] = [];
afterEach(() => {
  for (const f of made.splice(0)) { f.nativeElement.remove(); f.destroy(); }
  vi.restoreAllMocks();
});

async function open<T>(type: Type<T>) {
  const f = TestBed.createComponent(type);
  made.push(f);
  const el = f.nativeElement as HTMLElement;
  document.body.append(el);
  await f.whenStable();
  const value = () => el.querySelector('textarea')!.value;
  const click = async (text: string) => { Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim() === text)!.click(); await f.whenStable(); };
  const type_ = async (text: string) => { const t = el.querySelector('textarea')!; t.value = text; t.dispatchEvent(new Event('input')); await f.whenStable(); };
  return { f, el, value, click, type: type_ };
}
type Page = Awaited<ReturnType<typeof open>>;

const TOOLS: [string, Type<unknown>, (p: Page) => Promise<void>, string, string][] = [
  ['JSON', JsonPage, async () => {}, '{"a":1}', '{"b":'],
  ['SVG', SvgPage, async () => {}, svg('one'), '<svg'],
  ['OpenAPI', OpenapiPage, async () => {}, spec('one'), '{"openapi":'],
  ['Markdown', MarkdownPage, async () => {}, '# one', '[broken]('],
  ['HTML to Markdown', MarkdownPage, (p) => p.click('HTML to Markdown'), '<p>one</p>', '<p'],
  ['Text to PDF', ToPdfPage, async () => {}, 'one', '**'],
];

describe.each(TOOLS)('files in %s', (_name, page, prepare, good, broken) => {
  const start = async () => { const p = await open(page); await prepare(p); return p; };
  const opened = (p: Page, text: string) => vi.waitFor(() => expect(p.value()).toBe(text));

  it('refuses a photo first or after a good file, says why, and changes nothing', async () => {
    const p = await start();
    const before = p.value();
    pickFiles(p.el, photo());
    await vi.waitFor(() => expect(zoneError(p.el)).toBe(`“secret.png” was not opened. ${NOT_TEXT}`));
    expect(p.value()).toBe(before);
    pickFiles(p.el, new File([good], 'good.txt'));
    await opened(p, good);
    expect(zoneError(p.el)).toBeUndefined();
    expect(zoneSaid(p.el)).toBe('“good.txt” opened.');
    pickFiles(p.el, new File([], 'empty.txt'));
    await vi.waitFor(() => expect(zoneError(p.el)).toBe('“empty.txt” was not opened. That file is empty.'));
    expect(p.value()).toBe(good);
    expect(JSON.stringify(record.mock.calls)).not.toMatch(/secret|good\.txt|empty/);
  });

  it('takes a drop anywhere, keeps the browser from opening it, and highlights the box', async () => {
    const p = await start();
    const over = Object.assign(new Event('dragover', { bubbles: true, cancelable: true }), { dataTransfer: { types: ['Files'], files: [], dropEffect: '' } });
    p.el.querySelector('h1')!.dispatchEvent(over);
    await p.f.whenStable();
    expect(p.el.querySelector('textarea')!.classList.contains('drop-over')).toBe(true);
    expect(dropFiles(p.el.querySelector('h1')!, new File([broken], 'broken.txt'))).toBe(true);
    await opened(p, broken);
    expect(p.el.querySelector('textarea')!.classList.contains('drop-over')).toBe(false);
  });

  it('keeps the newer of two quick choices', async () => {
    const p = await start();
    const old = slow('old', 'old.txt');
    pickFiles(p.el, old.f);
    pickFiles(p.el, new File([good], 'new.txt'));
    await opened(p, good);
    old.done();
    await new Promise((r) => setTimeout(r));
    expect(p.value()).toBe(good);
  });
});

it('SVG keeps the finished result when a file is refused, and checks a file from the Open page', async () => {
  const files = TestBed.inject(FileHandoff);
  files.hold([photo()]);
  files.send('svg');
  const p = await open(SvgPage);
  await vi.waitFor(() => expect(zoneError(p.el)).toContain(NOT_TEXT));
  expect(p.el.querySelector('.compare')).not.toBeNull();
  expect(p.el.querySelectorAll<HTMLTextAreaElement>('textarea')[1].value).toContain('<svg');
});

describe('Markdown', () => {
  it('asks before a file replaces own text, and announces nothing after a no', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const p = await open(MarkdownPage);
    await p.type('mine');
    pickFiles(p.el, new File(['# file'], 'a.md'));
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await p.f.whenStable();
    expect([p.value(), zoneSaid(p.el)]).toEqual(['mine', '']);
    confirm.mockReturnValue(true);
    pickFiles(p.el, new File(['# file'], 'a.md'));
    await vi.waitFor(() => expect(p.value()).toBe('# file'));
  });

  it('forgets the message and a slow file when the mode changes', async () => {
    const p = await open(MarkdownPage);
    const before = p.value();
    pickFiles(p.el, photo());
    await vi.waitFor(() => expect(zoneError(p.el)).toBeTruthy());
    const late = slow('late', 'late.md');
    pickFiles(p.el, late.f);
    await p.click('HTML to Markdown');
    late.done();
    await p.click('Write Markdown');
    expect([zoneError(p.el), zoneSaid(p.el), p.value()]).toEqual([undefined, '', before]);
  });
});

describe('Hash and Checksum take any file', () => {
  const folder = () => { const f = new File(['x'], 'folder'); f.slice = () => Object.assign(new Blob(), { arrayBuffer: async () => { throw new Error('no'); } }); return f; };

  it.each([['Hash', HashPage], ['Checksum', CryptoPage]] as [string, Type<unknown>][])('%s: opens a photo, keeps it when a folder is dropped, and goes back to text', async (_n, page) => {
    const p = await open(page);
    pickFiles(p.el, photo());
    await vi.waitFor(() => expect(p.el.textContent).toContain('secret.png · 12 bytes'));
    dropFiles(document.body, folder());
    await vi.waitFor(() => expect(zoneError(p.el)).toBe('“folder” was not opened. This file could not be read.'));
    expect(p.el.textContent).toContain('secret.png · 12 bytes');
    await p.click('Use text instead');
    expect(p.el.querySelector('textarea')).not.toBeNull();
    expect(document.activeElement).toBe(p.el.querySelector('input[type=file]'));
    expect(zoneError(p.el)).toBeUndefined();
    expect(JSON.stringify(record.mock.calls)).not.toContain('secret');
  });

  it('Hash does not leave a file to the browser in a mode that takes none', async () => {
    const p = await open(HashPage);
    await p.click('Base64');
    expect(p.el.querySelector<HTMLElement>('app-file-drop')!.hidden).toBe(true);
    expect(dropFiles(document.body, photo())).toBe(true);
    await p.click('Hash');
    expect(p.el.querySelector('textarea')).not.toBeNull();
  });
});

const sized = (bytes: number, name: string) => new File([new Uint8Array(bytes).fill(97)], name);
const TOO_LARGE = (name: string, mb: number) => `“${name}” was not opened. This file is too large (limit ${mb} MB).`;

describe('size limits', () => {
  it.each([
    ['SVG', SvgPage, 2 * 1024 * 1024, 2],
    ['OpenAPI', OpenapiPage, 5_000_000, 5],
    ['Markdown', MarkdownPage, 1_000_000, 1],
    ['Text to PDF', ToPdfPage, 2 * 1024 * 1024, 2],
  ] as [string, Type<unknown>, number, number][])('%s: one byte over the limit is refused and the text stays', async (_n, page, limit, mb) => {
    const p = await open(page);
    const before = p.value();
    pickFiles(p.el, sized(limit + 1, 'big.txt'));
    await vi.waitFor(() => expect(zoneError(p.el)).toBe(TOO_LARGE('big.txt', mb)));
    expect(p.value()).toBe(before);
  });

  it('HTML to Markdown has the same 1 MB limit', async () => {
    const p = await open(MarkdownPage);
    await p.click('HTML to Markdown');
    pickFiles(p.el, sized(1_000_001, 'big.html'));
    await vi.waitFor(() => expect(zoneError(p.el)).toBe(TOO_LARGE('big.html', 1)));
    expect(p.value()).toBe('');
  });

  it('JSON has no limit', async () => {
    const p = await open(JsonPage);
    const text = '"' + 'a'.repeat(5_100_000) + '"';
    pickFiles(p.el, new File([text], 'big.json'));
    await vi.waitFor(() => expect(p.value().length).toBe(text.length));
    expect(zoneError(p.el)).toBeUndefined();
  });
});

describe('several files at once', () => {
  it.each([
    ['JSON', JsonPage, 'b.json'],
    ['SVG', SvgPage, 'b.svg'],
    ['OpenAPI', OpenapiPage, 'b.yaml'],
    ['Markdown', MarkdownPage, 'b.md'],
    ['Text to PDF', ToPdfPage, 'b.md'],
  ] as [string, Type<unknown>, string][])('%s opens the one it takes and says the others were left out', async (_n, page, name) => {
    const p = await open(page);
    dropFiles(document.body, photo(), new File(['wanted'], name));
    await vi.waitFor(() => expect(p.value()).toBe('wanted'));
    expect(zoneError(p.el)).toBeUndefined();
    expect(p.el.textContent).toContain('Only one file can be open here. The others were left out.');
  });
});

describe('leaving the page or the mode while a file is read', () => {
  it.each([['Markdown', MarkdownPage], ['Text to PDF', ToPdfPage]] as [string, Type<unknown>][])('%s asks nothing after the page is gone', async (_n, page) => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const p = await open(page);
    await p.type('mine');
    const late = slow('late', 'late.md');
    pickFiles(p.el, late.f);
    p.f.destroy();
    made.splice(made.indexOf(p.f as never), 1);
    late.done();
    await new Promise((r) => setTimeout(r));
    expect(confirm).not.toHaveBeenCalled();
    p.el.remove();
  });

  it('Markdown asks about text typed while the file was still being read', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const p = await open(MarkdownPage);
    const late = slow('late', 'late.md');
    pickFiles(p.el, late.f);
    await p.type('typed meanwhile');
    late.done();
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
    await p.f.whenStable();
    expect(p.value()).toBe('typed meanwhile');
  });

  it('a newer file that is refused also ends the older one', async () => {
    const p = await open(JsonPage);
    const before = p.value();
    const late = slow('late', 'late.json');
    pickFiles(p.el, late.f);
    pickFiles(p.el, photo());
    await vi.waitFor(() => expect(zoneError(p.el)).toContain('secret.png'));
    late.done();
    await new Promise((r) => setTimeout(r));
    expect(p.value()).toBe(before);
  });

  it.each([
    ['Hash', HashPage, 'Base64', 'Hash'],
    ['Checksum', CryptoPage, 'Encrypt', 'Checksum'],
  ] as [string, Type<unknown>, string, string][])('%s drops a slow file when the mode changes', async (_n, page, away, back) => {
    const p = await open(page);
    let done!: () => void;
    const wait = new Promise<void>((ok) => (done = ok));
    const f = new File(['x'], 'late.bin');
    f.slice = () => Object.assign(new Blob(), { arrayBuffer: async () => { await wait; return new ArrayBuffer(1); } });
    pickFiles(p.el, f);
    const mode = (name: string) => Array.from(p.el.querySelectorAll('button')).find((b) => b.textContent!.trim().startsWith(name))!.click();
    mode(away);
    await p.f.whenStable();
    done();
    await new Promise((r) => setTimeout(r));
    mode(back);
    await p.f.whenStable();
    expect(p.el.textContent).not.toContain('late.bin');
  });
});

it('opening and refusing files stores nothing about them', async () => {
  localStorage.clear();
  sessionStorage.clear();
  const p = await open(JsonPage);
  pickFiles(p.el, new File(['{"password":"hunter2"}'], 'private-name.json'));
  await vi.waitFor(() => expect(p.value()).toContain('hunter2'));
  pickFiles(p.el, photo());
  await vi.waitFor(() => expect(zoneError(p.el)).toBeTruthy());
  const stored = JSON.stringify([{ ...localStorage }, { ...sessionStorage }, record.mock.calls]);
  expect(stored).not.toMatch(/hunter2|private-name|secret/);
});
