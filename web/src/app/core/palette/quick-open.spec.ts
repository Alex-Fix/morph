import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { dropFiles } from '../../shared/file-drop.testing';
import { CHROME_RUNTIME } from '../extension/extension-bridge';
import { StatsService } from '../stats/stats.service';
import { QuickOpen } from './quick-open';

/** The app right after its first render: the window of Ctrl+K has not been loaded, because loading takes at least one turn. */
function start() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
      { provide: CHROME_RUNTIME, useValue: null },
      { provide: StatsService, useValue: { start: vi.fn(), record: vi.fn(() => Promise.resolve()), enabled: () => true } },
    ],
  });
  const f = TestBed.createComponent(App);
  const el = f.nativeElement as HTMLElement;
  document.body.append(el);
  f.detectChanges();
  expect(el.querySelector('app-palette')).toBeNull();
  const early = el.querySelector<HTMLDialogElement>('app-quick-open > dialog')!;
  const box = early.querySelector('input')!;
  const key = (k: string, init: KeyboardEventInit = {}) => box.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }));
  const open = () => { key('k', { ctrlKey: true }); };
  /** Types at the cursor, as the browser does. */
  const type = (s: string) => { box.setRangeText(s, box.selectionStart!, box.selectionEnd!, 'end'); box.dispatchEvent(new Event('input', { bubbles: true })); };
  const paste = (data: { text?: string; files?: File[] }) => {
    const e = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: () => data.text ?? '', files: data.files ?? [], types: [] } });
    box.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const real = () => el.querySelector<HTMLDialogElement>('app-palette dialog');
  const until = (check: () => void) => vi.waitFor(async () => { await f.whenStable(); check(); }, { timeout: 8000, interval: 20 });
  /** The real window has taken over: its box, what it holds and its first row. */
  const after = async () => {
    await until(() => expect(real()?.open).toBe(true));
    expect(early.open).toBe(false);
    expect(box.value).toBe('');
    expect(document.activeElement).toBe(real()!.querySelector('input'));
    return { box: real()!.querySelector<HTMLInputElement>('input')!, held: real()!.querySelector('#pal-held')?.textContent ?? null, rows: Array.from(real()!.querySelectorAll('li .label'), (r) => r.textContent) };
  };
  return { f, el, early, box, key, open, type, paste, real, until, after, router: TestBed.inject(Router) };
}

const behind = vi.fn();
const names = ['paste', 'drop', 'dragover'];
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  behind.mockClear();
  for (const n of names) document.addEventListener(n, behind);
  Element.prototype.scrollIntoView ??= () => undefined;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => {
  for (const n of names) document.removeEventListener(n, behind);
  document.querySelectorAll('app-root, div[id^=root]').forEach((e) => e.remove());
  TestBed.resetTestingModule();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Ctrl+K before its window has loaded', () => {
  it('opens a box at once, and what is typed goes on in the real one, with the cursor where it was', async () => {
    const a = start();
    a.open();
    expect(a.early.open).toBe(true);
    expect(document.activeElement).toBe(a.box);
    a.type('sgn a pdf');
    a.box.setSelectionRange(1, 1);
    a.type('i');
    const w = await a.after();
    expect([w.box.value, w.box.selectionStart, w.box.selectionEnd]).toEqual(['sign a pdf', 2, 2]);
    expect(w.rows[0]).toBe('Sign a PDF');
  });

  it('Enter is not lost', async () => {
    const a = start();
    a.open();
    a.type('sign a pdf');
    a.key('Enter');
    await a.until(() => expect(a.router.url).toBe('/pdf'));
    expect(a.real()!.open).toBe(false);
  });

  it('Enter with an amount waits for the units too', async () => {
    const a = start();
    a.open();
    a.type('10 km in miles');
    a.key('Enter');
    await a.until(() => expect(a.el.querySelector('app-utils-page .value')?.textContent).toBe('6.213711922'));
  });

  it('short pasted text goes where it was pasted, between what was typed before and after it', async () => {
    const a = start();
    a.open();
    a.type('sign ');
    expect(a.paste({ text: 'a pd' })).toBe(true);
    a.type('f');
    const w = await a.after();
    expect([w.box.value, w.box.selectionStart]).toEqual(['sign a pdf', 10]);
    expect(behind).not.toHaveBeenCalled();
  });

  it('pasted text that can be secret is never shown, and is held', async () => {
    const a = start();
    a.open();
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2VjcmV0c2VjcmV0';
    a.paste({ text: jwt });
    expect(a.box.value).toBe('');
    a.f.detectChanges();
    expect(a.early.querySelector('[role=status]')!.textContent).toContain('Pasted text · Opening…');
    const w = await a.after();
    expect(w.held).toContain('JWT');
    expect(a.el.innerHTML).not.toContain(jwt);
  });

  it('typing after it forgets it', async () => {
    const a = start();
    a.open();
    a.paste({ text: '{"a":1}' });
    a.type('json');
    const w = await a.after();
    expect([w.box.value, w.held]).toEqual(['json', null]);
  });

  it('dropped and pasted files are held, and the page behind gets nothing', async () => {
    const a = start();
    a.open();
    expect(dropFiles(a.early, new File(['x'], 'report.pdf'))).toBe(true);
    const w = await a.after();
    expect(w.held).toContain('report.pdf');
    expect(w.rows[0]).toBe('Make a PDF smaller');
    expect(behind).not.toHaveBeenCalled();
  });

  it('typed text gives way to a file or text that is held after it', async () => {
    for (const give of [(a: ReturnType<typeof start>) => void dropFiles(a.early, new File(['x'], 'report.pdf')), (a: ReturnType<typeof start>) => void a.paste({ text: '{"a":1}' })]) {
      const a = start();
      a.open();
      a.type('sign');
      give(a);
      const w = await a.after();
      expect(w.held).not.toBeNull();
      expect(w.box.value).toBe('');
      a.el.remove();
      TestBed.resetTestingModule();
    }
  });

  it('a paste with nothing in it keeps the one before, and the message about too long text stays', async () => {
    const a = start();
    a.open();
    a.paste({ text: 'x'.repeat(2_000_001) });
    a.paste({});
    a.type('json');
    a.key('Enter');
    const w = await a.after();
    expect(w.box.value).toBe('json');
    expect(a.real()!.querySelector('.problem')!.textContent).toContain('too long');
  });

  it('the arrow keys move before Enter opens', async () => {
    const a = start();
    a.open();
    a.type('sign a pdf');
    a.key('ArrowDown');
    a.key('Enter');
    await a.until(() => expect(a.router.url).toBe('/pdf'));
    // The second row is the tool, not the job, so no action is remembered.
    expect(localStorage.getItem('morph.recent-actions')).toBeNull();
  });

  it('a composition that does not end is not waited for, and Ctrl+K then hands the text over', async () => {
    for (const again of [false, true]) {
      const a = start();
      a.open();
      a.box.dispatchEvent(new Event('compositionstart'));
      a.type('hello');
      await a.until(() => expect(a.real()).not.toBeNull());
      if (again) { a.open(); expect(a.early.open).toBe(false); }
      expect((await a.after()).box.value).toBe('hello');
      a.el.remove();
      TestBed.resetTestingModule();
    }
  });

  it('Ctrl+K again closes it, and it stays closed and empty', async () => {
    const a = start();
    a.open();
    a.type('secret');
    a.open();
    expect(a.early.open).toBe(false);
    await a.until(() => expect(a.real()).not.toBeNull());
    expect([a.real()!.open, a.box.value]).toEqual([false, '']);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    expect(a.early.open).toBe(false);
    expect((await a.after()).box.value).toBe('');
  });

  it('text of an input method is not cut off halfway', async () => {
    const a = start();
    a.open();
    a.box.dispatchEvent(new Event('compositionstart'));
    a.type('nihon');
    await a.until(() => expect(a.real()).not.toBeNull());
    expect([a.early.open, a.real()!.open]).toEqual([true, false]);
    a.box.dispatchEvent(new Event('compositionend'));
    expect((await a.after()).box.value).toBe('nihon');
  });

  it('says when it cannot be loaded, keeps the text, and Enter or the button tries again', async () => {
    const a = start();
    const quick = a.f.debugElement.query(By.directive(QuickOpen)).componentInstance as unknown as { palette: { now: unknown; get(): Promise<unknown> } };
    const real = quick.palette;
    let works = false;
    quick.palette = { get now() { return works ? real.now : null; }, get: () => (works ? real.get() : Promise.resolve(null)) };
    a.open();
    a.type('sign a pdf');
    await a.until(() => expect(a.early.querySelector('[role=alert]')?.textContent).toContain('could not be loaded'));
    expect(a.box.value).toBe('sign a pdf');
    works = true;
    a.early.querySelector('button')!.click();
    expect((await a.after()).box.value).toBe('sign a pdf');
  });
});
