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
    expect(a.heldLine()).toBe('report.pdf 1.1 MB');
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
    expect(a.pal.querySelector('.problem')).toBeNull(); // the person's own choice needs no message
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

describe('keyboard and touch with a file in Ctrl+K', () => {
  it('the arrow keys work from the Remove button', async () => {
    const a = await start();
    await a.drop(pdf());
    const remove = a.pal.querySelector<HTMLButtonElement>('.held button')!;
    remove.focus();
    await a.press('ArrowDown', remove);
    expect(document.activeElement).toBe(a.box);
    expect(a.row('Sign a PDF').getAttribute('aria-selected')).toBe('true');
  });

  it('on a touch screen the box lets go of the focus, so the keyboard closes', async () => {
    const a = await start();
    expect(document.activeElement).toBe(a.box);
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('coarse') })) as unknown as typeof window.matchMedia;
    try { await a.drop(pdf()); } finally { window.matchMedia = real; }
    expect(document.activeElement).not.toBe(a.box);
    expect(a.heldLine()).toContain('report.pdf');
  });
});

describe('text in Ctrl+K', () => {
  it('shows the kind and the length, never the text', async () => {
    const a = await start();
    expect(await a.paste({ text: `{"password":"hunter2","x":"${'y'.repeat(1200)}"}` })).toBe(true);
    expect(a.heldLine()).toBe('Pasted text JSON · Characters: 1,229');
    expect(a.rows()[0]).toBe('JSON formatter');
    expect(a.el.innerHTML).not.toContain('hunter2');
    expect(a.box.value).toBe('');
    await a.paste({ text: 'https://example.com/zyx' });
    expect(a.heldLine()).toBe('Pasted text Link · Characters: 23');
    expect(a.rows()).toEqual(['Make a QR code', 'Encode and decode text']);
    await a.paste({ text: 'two\nlines' });
    expect(a.heldLine()).toBe('Pasted text Characters: 9');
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
    expect(a.pal.querySelector('.problem')!.textContent).toContain('The new text is too long to paste here (limit 2,000,000 characters)');
    expect(a.heldLine()).toBeNull();
    expect(behind).not.toHaveBeenCalled();
  });

  it('text wins over a picture of it, but not when there are no letters', async () => {
    const a = await start();
    await a.paste({ text: 'a\tb\n1\t2', files: [png()] });
    expect(a.heldLine()).toBe('Pasted text CSV · Characters: 7');
    await a.paste({ text: '\n', files: [png()] });
    expect(a.heldLine()).toContain('image.png');
    // Some systems put the name of a copied file there as text.
    await a.paste({ text: 'report.pdf', files: [pdf()] });
    expect(a.heldLine()).toBe('report.pdf 1.1 MB');
  });

  it('a link arrives without the spaces around it', async () => {
    const a = await start();
    const take = vi.spyOn(TestBed.inject(Handoff), 'take');
    await a.paste({ text: '  https://example.com/a \r\n' });
    await a.press('Enter');
    await a.until(() => expect(a.router.url).toBe('/qr'));
    expect(take.mock.results.map((r) => r.value)).toContainEqual({ text: 'https://example.com/a', mode: undefined });
  }, 30_000);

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

describe('a hand-over from Ctrl+K that is still under way', () => {
  /** The code of the PDF, JSON and QR tools loads only when `load` is called; `fail` stands for a lost connection. */
  async function slow() {
    const a = await start('/guide');
    const waiting: { path: string; load: () => void; fail: () => void }[] = [];
    const real = a.router.config;
    a.router.resetConfig(real.map((r) => !['pdf', 'json', 'qr'].includes(r.path ?? '') ? r : {
      ...r,
      loadComponent: () => new Promise((ok, no) => waiting.push({ path: r.path!, load: () => ok(r.loadComponent!() as never), fail: () => no(new Error('offline')) })),
    }));
    // Not `until`: the app is not stable while a page loads.
    const loading = (path: string) => vi.waitFor(() => expect(waiting.map((w) => w.path)).toContain(path), { timeout: 3000, interval: 10 });
    const settle = async () => { for (const w of waiting) w.load(); await new Promise((r) => setTimeout(r, 300)); await a.f.whenStable(); };
    return { ...a, waiting, loading, settle };
  }

  it.each(['Remove', 'typing', 'close', 'another file'] as const)('%s cancels it: the page stays and no tool gets the file', async (how) => {
    const a = await slow();
    await a.drop(pdf());
    a.row('Sign a PDF').click();
    await a.loading('pdf');
    if (how === 'Remove') a.pal.querySelector<HTMLButtonElement>('.held button')!.click();
    else if (how === 'typing') await a.type('json');
    else if (how === 'close') a.pal.close();
    else await a.drop(pdf('other.pdf'));
    await a.settle();
    expect(a.router.url).toBe('/guide');
    expect(TestBed.inject(FileHandoff).take('pdf')).toBeNull();
    expect(localStorage.getItem(RECENT_ACTIONS_KEY)).toBeNull();
    expect(a.pal.open).toBe(how !== 'close');
    if (how === 'another file') expect(a.heldLine()).toContain('other.pdf');
    if (how === 'typing') expect(a.box.value).toBe('json');
  }, 30_000);

  it('pasted text is forgotten too', async () => {
    const a = await slow();
    await a.paste({ text: '{"a":1}' });
    void a.press('Enter');
    await a.loading('json');
    a.pal.close();
    await a.settle();
    expect(a.router.url).toBe('/guide');
    expect(TestBed.inject(Handoff).take('json')).toBeNull();
  }, 30_000);

  it('another row wins, the same row twice counts once', async () => {
    const a = await slow();
    const go = vi.spyOn(TestBed.inject(Handoff), 'deliver');
    await a.paste({ text: '{"a":1}' });
    a.row('JSON formatter').click();
    a.row('JSON formatter').click();
    await a.loading('json');
    expect(go).toHaveBeenCalledOnce();
    a.row('Make a QR code').click();
    await a.loading('qr');
    for (const w of a.waiting) w.load();
    await a.until(() => expect(a.pal.open).toBe(false));
    expect(a.router.url).toBe('/qr');
    expect(TestBed.inject(Handoff).take('json')).toBeNull();
  }, 30_000);

  it('says "Opening…" when the tool takes a while, and not after a cancel', async () => {
    const a = await slow();
    const status = () => a.pal.querySelector('[role=status]')!.textContent!.trim();
    await a.drop(pdf());
    a.row('Sign a PDF').click();
    await a.loading('pdf');
    expect(status()).toContain('report.pdf');
    await vi.waitFor(() => expect(a.row('Sign a PDF').querySelector('.hint')!.textContent).toBe('Opening…'), { timeout: 3000 });
    expect(status()).toBe('Opening…');
    expect(a.row('Split a PDF').querySelector('.hint')!.textContent).toBe('PDF tools');
    a.pal.querySelector<HTMLButtonElement>('.held button')!.click();
    await a.settle();
    expect(a.pal.textContent).not.toContain('Opening…');
  }, 30_000);

  it('says that a tool could not be loaded, and keeps the file', async () => {
    const a = await slow();
    await a.drop(pdf());
    a.row('Sign a PDF').click();
    await a.loading('pdf');
    a.waiting[0].fail();
    await a.until(() => expect(a.pal.querySelector('.problem')?.textContent).toContain('This tool could not be opened.'));
    expect(a.heldLine()).toContain('report.pdf');
    expect(TestBed.inject(FileHandoff).take('pdf')).toBeNull();
  }, 30_000);

  it('a text file with only a byte order mark opens the tool', async () => {
    const a = await start('/guide');
    await a.drop(new File([new Uint8Array([0xef, 0xbb, 0xbf])], 'empty.json'));
    a.row('JSON formatter').click();
    await a.until(() => expect(a.router.url).toBe('/json'));
    await a.until(() => expect(a.pal.open).toBe(false));
  }, 30_000);
});

describe('the edges of dropping and pasting in Ctrl+K', () => {
  const drag = (on: Element, name: 'dragover' | 'drop', types: string[], files: File[] = []) => {
    const ev = Object.assign(new Event(name, { bubbles: true, cancelable: true }), { dataTransfer: { types, files, dropEffect: 'none' } });
    on.dispatchEvent(ev);
    return ev;
  };

  it('marks the window while a file is over it, until it leaves', async () => {
    const a = await start();
    const box = a.pal.querySelector('.box')!;
    expect(drag(box, 'dragover', ['Files']).defaultPrevented).toBe(true);
    await a.f.whenStable();
    expect(box.classList).toContain('drop-over');
    expect(behind).not.toHaveBeenCalled();
    await a.until(() => expect(box.classList).not.toContain('drop-over'));
  });

  it('dragged text is left to the browser and holds nothing', async () => {
    const a = await start();
    expect(drag(a.box, 'dragover', ['text/plain']).defaultPrevented).toBe(false);
    expect(drag(a.box, 'drop', ['text/plain']).defaultPrevented).toBe(false);
    await a.f.whenStable();
    expect(a.heldLine()).toBeNull();
    expect(a.pal.querySelector('.box')!.classList).not.toContain('drop-over');
  });

  it('an empty clipboard or an empty drop changes nothing that is held', async () => {
    const a = await start();
    await a.drop(pdf());
    expect(await a.paste({})).toBe(false);
    drag(a.box, 'drop', ['Files']);
    await a.f.whenStable();
    expect(a.heldLine()).toBe('report.pdf 1.1 MB');
  });

  it('an empty file and very many files are held, with something to do', async () => {
    const a = await start();
    await a.drop(new File([], 'nothing.bin'));
    expect(a.heldLine()).toBe('nothing.bin 0 B');
    expect(a.rows()).toEqual(['Make a ZIP file']);
    await a.drop(...Array.from({ length: 1000 }, (_, i) => new File(['x'], `${i}.bin`)));
    expect(a.heldLine()).toContain('and 999 more');
    expect(a.rows()).toEqual(['Make a ZIP file']);
  });
});
