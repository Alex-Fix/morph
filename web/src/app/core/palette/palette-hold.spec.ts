import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { dropFiles } from '../../shared/file-drop.testing';
import { ExtensionArrival } from '../extension/extension-arrival';
import { CHROME_RUNTIME } from '../extension/extension-bridge';
import { FileHandoff } from '../files/file-handoff';
import { Handoff } from '../handoff/handoff';
import { StatsService } from '../stats/stats.service';
import { RECENT_ACTIONS_KEY } from '../tools/tool-prefs';

const record = vi.fn((_event?: unknown) => Promise.resolve());

/** The whole app with Ctrl+K open. `behind` hears every paste and drop that reaches the page. */
async function start(url = '/') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
      { provide: CHROME_RUNTIME, useValue: null },
      { provide: StatsService, useValue: { start: vi.fn(), record, enabled: () => true } },
    ],
  });
  const f = TestBed.createComponent(App);
  const el = f.nativeElement as HTMLElement;
  document.body.append(el);
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  await f.whenStable();
  const pal = el.querySelector<HTMLDialogElement>('app-palette dialog')!;
  const box = pal.querySelector<HTMLInputElement>('input[role=combobox]')!;
  const press = async (key: string, on: EventTarget = box) => { on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ctrlKey: key === 'k' })); await f.whenStable(); };
  const open = () => press('k', document.body);
  const paste = async (data: { text?: string; files?: File[] }, on: EventTarget = box) => {
    const ev = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: (t: string) => (t === 'text/plain' ? data.text ?? '' : ''), files: data.files ?? [], items: [], types: [] } });
    on.dispatchEvent(ev);
    await f.whenStable();
    return ev.defaultPrevented;
  };
  const drop = async (...files: File[]) => { const taken = dropFiles(pal, ...files); await f.whenStable(); return taken; };
  const type = async (s: string) => { box.value = s; box.dispatchEvent(new Event('input')); await f.whenStable(); };
  const rows = () => Array.from(pal.querySelectorAll('[role=option] .label'), (r) => r.textContent);
  const row = (label: string) => Array.from(pal.querySelectorAll<HTMLElement>('[role=option]')).find((r) => r.querySelector('.label')!.textContent === label)!;
  const heldLine = () => pal.querySelector('#pal-held')?.textContent ?? null;
  const until = (check: () => void) => vi.waitFor(async () => { await f.whenStable(); check(); }, { timeout: 8000, interval: 20 });
  const main = () => el.querySelector<HTMLElement>('main')!;
  await open();
  return { f, el, router, pal, box, press, open, paste, drop, type, rows, row, heldLine, until, main };
}

const behind = vi.fn();
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  record.mockClear();
  behind.mockClear();
  for (const n of ['paste', 'drop', 'dragover']) { document.addEventListener(n, behind); window.addEventListener(n, behind); }
  Element.prototype.scrollIntoView ??= () => undefined;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => {
  for (const n of ['paste', 'drop', 'dragover']) { document.removeEventListener(n, behind); window.removeEventListener(n, behind); }
  document.querySelectorAll('app-root, div[id^=root]').forEach((e) => e.remove());
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

const pdf = (name = 'report.pdf') => new File([new Uint8Array(1_150_000)], name, { type: 'application/pdf' });
const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'image.png', { type: 'image/png' });

describe('files in Ctrl+K', () => {
  it('a dropped file shows its name, size and actions, and nothing reaches the page behind', async () => {
    const a = await start('/image');
    expect(await a.drop(pdf())).toBe(true);
    expect(a.heldLine()).toBe('report.pdf · 1.1 MB');
    expect(a.rows().slice(0, 3)).toEqual(['Make a PDF smaller', 'Sign a PDF', 'Split a PDF']);
    expect(a.pal.querySelector('[role=status]')!.textContent).toContain('report.pdf, 1.1 MB');
    expect(behind).not.toHaveBeenCalled();
    expect(TestBed.inject(FileHandoff).held()).toEqual([]);
    expect(a.router.url).toBe('/image');
  });

  it('a pasted picture does not load in the image tool behind', async () => {
    const a = await start('/image');
    expect(await a.paste({ files: [png()] })).toBe(true);
    expect(a.heldLine()).toContain('image.png');
    // Also with the focus outside the box.
    expect(await a.paste({ files: [png(), png()] }, document.body)).toBe(true);
    expect(a.heldLine()).toContain('and 1 more');
    expect(a.rows()).toContain('Compare two pictures');
    expect(behind).not.toHaveBeenCalled();
    expect(a.main().textContent).not.toContain('image.png');
  });

  it('closed, it leaves paste and drop to the page', async () => {
    const a = await start('/guide');
    await a.press('k', document.body);
    expect(a.pal.open).toBe(false);
    await a.paste({ text: '{"a":1}' }, document.body);
    dropFiles(document.body, png());
    expect(behind).toHaveBeenCalledTimes(4);
    await a.open();
    expect(a.heldLine()).toBeNull();
  });

  it('typing, Remove and closing forget it', async () => {
    const a = await start();
    await a.drop(pdf());
    await a.type('json');
    expect(a.heldLine()).toBeNull();
    expect(a.rows()).toContain('JSON formatter');

    await a.drop(pdf());
    expect(a.box.value).toBe('');
    a.pal.querySelector<HTMLButtonElement>('.held button')!.click();
    await a.f.whenStable();
    expect(a.heldLine()).toBeNull();
    expect(document.activeElement).toBe(a.box);

    await a.drop(pdf());
    a.pal.close();
    await a.until(() => expect(a.heldLine()).toBeNull());
    await a.open();
    expect(a.heldLine()).toBeNull();
  });

  it('"Open a file" keeps the window and holds what was chosen', async () => {
    const a = await start();
    const picker = a.pal.querySelector<HTMLInputElement>('input[type=file]')!;
    const click = vi.spyOn(picker, 'click').mockImplementation(() => undefined);
    a.row('Open a file').click();
    expect(click).toHaveBeenCalledOnce();
    expect(a.pal.open).toBe(true);
    Object.defineProperty(picker, 'files', { value: [pdf()], configurable: true });
    picker.dispatchEvent(new Event('change'));
    await a.f.whenStable();
    expect(a.heldLine()).toContain('report.pdf');
  });

  it('Enter gives the file to the tool once, on the right tab, and the action is remembered', async () => {
    const a = await start();
    const go = vi.spyOn(TestBed.inject(FileHandoff), 'deliver');
    const take = vi.spyOn(TestBed.inject(FileHandoff), 'takeWithMode');
    await a.drop(pdf());
    await a.press('ArrowDown');
    a.box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    a.box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await a.until(() => expect(a.pal.open).toBe(false));
    expect(go).toHaveBeenCalledOnce();
    expect(a.router.url).toBe('/pdf');
    expect(take.mock.results.map((r) => r.value)).toContainEqual({ files: [expect.objectContaining({ name: 'report.pdf' })], mode: 'sign' });
    expect({ ...localStorage }[RECENT_ACTIONS_KEY]).toBe('["pdf-sign"]');
    expect(document.activeElement).toBe(a.main());
    expect(a.heldLine()).toBeNull();
  }, 30_000);

  it('a file that is not text is refused in the window and stays', async () => {
    const a = await start();
    await a.drop(new File([new Uint8Array(600)], 'broken.json', { type: 'application/json' }));
    a.row('JSON formatter').click();
    await a.until(() => expect(a.pal.querySelector('.problem')?.textContent).toContain('broken.json'));
    expect(a.pal.open).toBe(true);
    expect(a.heldLine()).toContain('broken.json');
    expect(a.router.url).toBe('/');
    await a.type('x');
    expect(a.pal.querySelector('.problem')).toBeNull();
  });

  it('when the page is not left, the file is still in the window and no tool can get it later', async () => {
    const a = await start();
    const move = vi.spyOn(a.router, 'navigate').mockResolvedValue(false);
    await a.drop(pdf());
    a.row('Sign a PDF').click();
    await a.until(() => expect(move).toHaveBeenCalled());
    await a.f.whenStable();
    expect(a.pal.open).toBe(true);
    expect(a.heldLine()).toContain('report.pdf');
    expect(TestBed.inject(FileHandoff).take('pdf')).toBeNull();
    expect(localStorage.getItem(RECENT_ACTIONS_KEY)).toBeNull();
    // Another try works.
    move.mockRestore();
    a.row('Sign a PDF').click();
    await a.until(() => expect(a.router.url).toBe('/pdf'));
  }, 30_000);
});

describe('text in Ctrl+K', () => {
  it('shows the kind and the length, never the text', async () => {
    const a = await start();
    expect(await a.paste({ text: `{"password":"hunter2","x":"${'y'.repeat(1200)}"}` })).toBe(true);
    expect(a.heldLine()).toBe('Pasted text · JSON · 1,229 characters');
    expect(a.rows()[0]).toBe('JSON formatter');
    expect(a.el.innerHTML).not.toContain('hunter2');
    expect(a.box.value).toBe('');
    await a.paste({ text: 'https://example.com/zyx' });
    expect(a.heldLine()).toBe('Pasted text · Link · 23 characters');
    expect(a.rows()).toEqual(['Make a QR code', 'Encode and decode text']);
    await a.paste({ text: 'two\nlines' });
    expect(a.heldLine()).toBe('Pasted text · 9 characters');
    expect(behind).not.toHaveBeenCalled();
  });

  it('short text is a normal paste, and too long text gives a message', async () => {
    const a = await start();
    expect(await a.paste({ text: '10 km' })).toBe(false);
    expect(a.heldLine()).toBeNull();
    // Not in the box: it goes there.
    expect(await a.paste({ text: 'merge pdf' }, document.body)).toBe(true);
    await a.until(() => expect(a.box.value).toBe('merge pdf'));
    expect(a.rows()[0]).toBe('Merge PDFs');
    expect(await a.paste({ text: 'a'.repeat(2_000_001) })).toBe(true);
    expect(a.pal.querySelector('.problem')!.textContent).toContain('limit 2,000,000 characters');
    expect(a.heldLine()).toBeNull();
    expect(behind).not.toHaveBeenCalled();
  });

  it('text wins over a picture of it, but not when there are no letters', async () => {
    const a = await start();
    await a.paste({ text: 'a\tb\n1\t2', files: [png()] });
    expect(a.heldLine()).toBe('Pasted text · CSV · 7 characters');
    await a.paste({ text: '\n', files: [png()] });
    expect(a.heldLine()).toContain('image.png');
  });

  it('goes to the tool that is already open, which then starts again, and content from the extension is forgotten', async () => {
    const a = await start('/json');
    const arrival = TestBed.inject(ExtensionArrival);
    arrival.receive({ kind: 'text', text: '{"old":1}', putback: 'id' }, 'ext');
    arrival.open({ tool: 'json' });
    await a.until(() => expect(a.main().querySelector('textarea')!.value).toBe('{"old":1}'));
    expect(arrival.held()).not.toBeNull();
    await a.paste({ text: '{"new":2}' });
    await a.press('Enter');
    await a.until(() => expect(a.main().querySelector('textarea')!.value).toBe('{"new":2}'));
    await a.until(() => expect(a.pal.open).toBe(false));
    expect(a.router.url).toBe('/json');
    expect(arrival.held()).toBeNull();
  }, 30_000);

  it('a file for the tool with content from the extension, and content that waits on the Open page, forget that too', async () => {
    const a = await start('/open');
    const arrival = TestBed.inject(ExtensionArrival);
    arrival.receive({ kind: 'image', name: 'old.png', mime: 'image/png', bytes: new Uint8Array([137, 80, 78, 71]) });
    await a.until(() => expect(a.main().textContent).toContain('old.png'));
    const take = vi.spyOn(TestBed.inject(Handoff), 'take');
    await a.drop(new File(['{"new":2}'], 'new.json'));
    a.row('JSON formatter').click();
    await a.until(() => expect(a.router.url).toBe('/json'));
    expect(take.mock.results.map((r) => r.value)).toContainEqual({ text: '{"new":2}', mode: undefined });
    expect(arrival.held()).toBeNull();
    expect(TestBed.inject(FileHandoff).held()).toEqual([]);
  }, 30_000);

  it('a secret is not in the address, the history, storage or the stats after paste, search and Enter', async () => {
    const a = await start();
    const push = vi.spyOn(TestBed.inject(Location), 'go');
    const replace = vi.spyOn(TestBed.inject(Location), 'replaceState');
    await a.paste({ text: '{"zyxsecret":1}' });
    await a.type('shrink photo zyxsecret');
    await a.paste({ text: '{"zyxsecret":1}' });
    await a.press('Enter');
    await a.until(() => expect(a.router.url).toBe('/json'));
    await a.until(() => expect(a.pal.open).toBe(false));
    expect(push).toHaveBeenCalled();
    expect(JSON.stringify([push.mock.calls, replace.mock.calls, location.href, history.state, { ...localStorage }, { ...sessionStorage }, record.mock.calls])).not.toMatch(/zyxsecret/i);
    await a.open();
    expect(a.pal.innerHTML).not.toMatch(/zyxsecret/i);
  }, 30_000);
});
