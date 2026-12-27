import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { CHROME_RUNTIME } from '../extension/extension-bridge';
import { I18n } from '../i18n/i18n.service';
import { StatsService } from '../stats/stats.service';
import { dropFiles, pickFiles } from '../../shared/file-drop.testing';

const record = vi.fn(() => Promise.resolve());

async function open(url: string) {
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
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  await f.whenStable();
  const at = async (path: string) => {
    await vi.waitFor(() => { expect(router.url).toBe(path); expect(router.currentNavigation()).toBeNull(); });
    await f.whenStable();
  };
  const type = async (selector: string, q: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = q;
    input.dispatchEvent(new Event('input'));
    await f.whenStable();
  };
  const press = async (selector: string, key: string) => {
    el.querySelector(selector)!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await f.whenStable();
  };
  const pressed = () => Array.from(el.querySelectorAll('main [aria-pressed=true], main [role=radio][aria-checked=true]'), (b) => b.textContent!.trim());
  /** The three ways to use a job from a page that is not the home page. */
  const via = {
    'menu Enter': async (q: string) => { await type('input.menu-search', q); await press('input.menu-search', 'Enter'); },
    'menu link': async (q: string) => { await type('input.menu-search', q); el.querySelector<HTMLAnchorElement>('nav app-job-links a')!.click(); await f.whenStable(); },
    'Ctrl+K': async (q: string) => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
      await f.whenStable();
      await type('app-palette input', q);
      await press('app-palette input', 'Enter');
    },
  };
  return { f, el, router, at, type, press, pressed, via };
}

/** The page component behind the router outlet. */
const page = <T>(f: Awaited<ReturnType<typeof open>>['f'], tag: string) => f.debugElement.query(By.css(tag)).componentInstance as T;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  record.mockClear();
  Element.prototype.scrollIntoView ??= () => undefined;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('a job used while already on its tool', () => {
  it.each(['menu Enter', 'menu link', 'Ctrl+K'] as const)('%s switches the tab, also the second time', async (name) => {
    const a = await open('/pdf');
    for (let i = 0; i < 2; i++) {
      a.el.querySelectorAll<HTMLButtonElement>('main .seg button')[0].click();
      await a.f.whenStable();
      expect(a.pressed()).toContain('Merge');
      await a.via[name]('sign a pdf');
      await vi.waitFor(() => expect(a.pressed()).toContain('Sign'));
      await a.at('/pdf');
    }
  });

  it.each(['menu Enter', 'menu link', 'Ctrl+K'] as const)('%s replaces the history entry, but adds one when it comes from another tool', async (name) => {
    const a = await open('/json');
    const push = vi.spyOn(TestBed.inject(Location), 'go');
    try {
      await a.via[name]('sign a pdf');
      await a.at('/pdf');
      expect(push).toHaveBeenCalledTimes(1);
      push.mockClear();
      for (const q of ['split a pdf', 'sign a pdf', 'sign a pdf']) {
        await a.via[name](q);
        await vi.waitFor(() => expect(a.pressed()).toContain(q.startsWith('split') ? 'Split' : 'Sign'));
        await a.at('/pdf');
      }
      expect(push).not.toHaveBeenCalled();
    } finally {
      push.mockRestore();
    }
  });
});

describe('a job link for a tool that is busy', () => {
  it.each([
    ['/video', 'app-video-page', 'trim a video', 'Convert', true],
    ['/audio', 'app-audio-page', 'speech to text', 'Convert', true],
    ['/archive', 'app-archive-page', 'make a zip', 'Open an archive', 'all'],
    ['/sheet', 'app-sheet-page', 'csv to excel', 'Open a spreadsheet', 'export'],
  ] as const)('%s keeps its tab and still cleans the address', async (url, tag, query, tab, value) => {
    const a = await open(url);
    const busy = page<{ busy: { set(v: unknown): void } }>(a.f, tag).busy;
    busy.set(value);
    await a.f.whenStable();
    const go = vi.spyOn(a.router, 'navigateByUrl');
    await a.via['Ctrl+K'](query);
    expect(go).toHaveBeenNthCalledWith(1, expect.stringContaining(`${url}?do=`), { replaceUrl: true });
    await go.mock.results[0].value;
    await a.at(url);
    expect(a.pressed()).toContain(tab);
    // Nothing is left pending: when the work ends the tab does not jump.
    busy.set(value === true ? false : null);
    await a.f.whenStable();
    expect(a.pressed()).toContain(tab);
  });
});

describe('video before a file is chosen', () => {
  it('shows its tabs, and a job link opens Trim', async () => {
    const a = await open('/video?do=trim');
    await a.at('/video');
    expect(Array.from(a.el.querySelectorAll('main .modes button'), (b) => b.textContent!.trim())).toEqual(['Convert', 'Trim']);
    expect(a.pressed()).toContain('Trim');
    expect(a.el.querySelector('main app-file-drop .zone > .note')!.textContent).toContain('Keep one part');
    await a.via['Ctrl+K']('mov to mp4');
    await vi.waitFor(() => expect(a.pressed()).toContain('Convert'));
  });
});

describe('audio before a file is chosen', () => {
  it('shows its tabs, and a job link opens Transcribe', async () => {
    const a = await open('/audio?do=transcribe');
    await a.at('/audio');
    const tabs = Array.from(a.el.querySelectorAll('main .segmented button'), (b) => b.textContent!.trim());
    expect(tabs).toEqual(['Convert', 'Transcribe', 'Notes']);
    expect(a.pressed()).toContain('Transcribe');
  });
  it('says first what the open tab does', async () => {
    const a = await open('/audio?do=transcribe');
    await a.at('/audio');
    const first = () => a.el.querySelector('main app-file-drop .zone > .note')!.textContent!;
    expect(first()).toContain('turn speech into text');
    await a.via['Ctrl+K']('wav to mp3');
    await vi.waitFor(() => expect(first()).toContain('Convert to MP3'));
    expect(a.el.querySelectorAll('main app-file-drop .zone > .note').length).toBe(1);
    await a.via['Ctrl+K']('melody to sheet music');
    await vi.waitFor(() => expect(first()).toContain('Write down the notes of a melody or a piano'));
    expect(a.pressed()).toContain('Notes');
  });
});

describe('phone menu and typed text', () => {
  it.each(['menu Enter', 'menu link'] as const)('%s closes the menu', async (name) => {
    const a = await open('/json');
    const button = a.el.querySelector<HTMLButtonElement>('.topbar .menu')!;
    button.click();
    await a.f.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    await a.via[name]('sign a pdf');
    await a.at('/pdf');
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it.each(['menu Enter', 'menu link', 'Ctrl+K'] as const)('%s keeps what was typed out of the address, history, storage and stats', async (name) => {
    const a = await open('/json');
    const push = vi.spyOn(TestBed.inject(Location), 'go');
    const replace = vi.spyOn(TestBed.inject(Location), 'replaceState');
    await a.via[name]('shrink photo secretword');
    await a.at('/photo');
    // TestBed has a history of its own, so the calls to it are read, not the browser's.
    expect(push).toHaveBeenCalled();
    const seen = JSON.stringify([push.mock.calls, replace.mock.calls, location.href, history.state, { ...localStorage }, { ...sessionStorage }, record.mock.calls]);
    expect(seen).not.toMatch(/secretword|shrink/);
    push.mockRestore();
    replace.mockRestore();
  });

  it('follows a language change while something is typed, with English words still working', async () => {
    const a = await open('/json');
    await a.type('input.menu-search', 'sign a pdf');
    const label = () => a.el.querySelector('nav app-job-links a b')!.textContent!;
    expect(label()).toBe('Sign a PDF');
    TestBed.inject(I18n).set('de');
    await vi.waitFor(() => expect(TestBed.inject(I18n).shown()).toBe('de'));
    await a.f.whenStable();
    expect(label()).not.toBe('Sign a PDF');
    expect(a.el.querySelector('nav app-job-links a')!.getAttribute('href')).toBe('/pdf?do=sign');
  });
});

describe('Enter on the home page', () => {
  const enter = async (a: Awaited<ReturnType<typeof open>>, q: string, init: KeyboardEventInit = {}) => {
    await a.type('input.search', q);
    a.el.querySelector('input.search')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...init }));
    await a.f.whenStable();
  };

  it('opens the first job, also after a typing mistake, and moves the focus to the page', async () => {
    const a = await open('/');
    document.body.append(a.el);
    await enter(a, 'ntoes');
    await a.at('/audio');
    expect(a.pressed()).toContain('Notes');
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('main'));
    a.el.remove();
  });

  it('opens the first tool when there is no job', async () => {
    const a = await open('/');
    await enter(a, 'pdf');
    await a.at('/pdf');
    expect(a.pressed()).toContain('Merge');
  });

  it.each([['nothing found', 'zzzzqqq', {}], ['an empty box', '  ', {}], ['text that an input method is confirming', 'notes', { isComposing: true }]] as const)('does nothing for %s', async (_name, q, init) => {
    const a = await open('/');
    const go = vi.spyOn(a.router, 'navigateByUrl');
    await enter(a, q, init);
    expect(go).not.toHaveBeenCalled();
    a.el.querySelector('input.menu-search')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ...init }));
    expect(go).not.toHaveBeenCalled();
  });

  it('says what was searched instead, once to see and once to hear, on the home page and in the menu', async () => {
    const a = await open('/');
    await a.type('input.search', 'speach to text');
    await a.type('input.menu-search', 'speach to text');
    const text = 'Showing results for: speech to text';
    expect(a.el.querySelector('main .corrected')!.textContent).toBe(text);
    expect(a.el.querySelector('main .found [role=status]')!.textContent).toMatch(new RegExp(`^\\s*${text}\\. `));
    expect(a.el.querySelector('nav .no-match')!.textContent).toBe(text);
    expect(a.el.querySelector('nav [role=status]')!.textContent).toMatch(new RegExp(`^${text}\\. 1 job link, `));
    await a.type('input.search', 'theme');
    expect(a.el.querySelector('main .corrected')).toBeNull();
  });

  it('marks the first result, a job or a tool, and only that one', async () => {
    const a = await open('/');
    for (const [q, inside] of [['notes', 'app-job-links li:first-child'], ['pdf', '.grid .wrap:first-of-type']] as const) {
      await a.type('input.search', q);
      const marks = a.el.querySelectorAll('main .enter');
      expect(marks.length, q).toBe(1);
      expect(marks[0].closest(inside), q).not.toBeNull();
    }
  });

  it('a chosen file leads to what can be done with it, and a drop while searching too', async () => {
    const a = await open('/');
    pickFiles(a.el, new File(['x'], 'song.mp3'));
    await a.at('/open');
    expect(a.el.querySelector('main')!.textContent).toContain('What do you want to do with it?');
    await a.router.navigateByUrl('/');
    await a.f.whenStable();
    await a.type('input.search', 'pdf');
    expect(dropFiles(document.body, new File(['x'], 'other.pdf'))).toBe(true);
    await a.at('/open');
    expect(a.el.querySelector('main')!.textContent).toContain('other.pdf');
  });
});

describe('Ctrl+K rows', () => {
  const key = (a: Awaited<ReturnType<typeof open>>, init: KeyboardEventInit) => { document.dispatchEvent(new KeyboardEvent('keydown', init)); return a.f.whenStable(); };
  const groups = (el: HTMLElement) => Array.from(el.querySelectorAll('app-palette [role=group]'), (g) => [el.querySelector(`#${g.getAttribute('aria-labelledby')}`)!.textContent, Array.from(g.querySelectorAll('li .label'), (l) => l.textContent)] as const);

  it('stand in named groups with the matching letters in bold, and the arrows go through all of them', async () => {
    const a = await open('/json');
    await key(a, { key: 'k', ctrlKey: true });
    await a.type('app-palette input', 'sign a pdf');
    const g = groups(a.el);
    expect(g[0]).toEqual(['Go straight to', ['Sign a PDF']]);
    expect(g[1][0]).toBe('Tools');
    expect(Array.from(a.el.querySelectorAll('app-palette li:first-child b'), (b) => b.textContent).slice(0, 2)).toEqual(['Sign', 'PDF']);
    const rows = Array.from(a.el.querySelectorAll('app-palette li'));
    expect(rows.map((r) => r.id)).toEqual(rows.map((_, i) => `pal-${i}`));
    await a.press('app-palette input', 'ArrowDown');
    expect(rows.findIndex((r) => r.getAttribute('aria-selected') === 'true')).toBe(1);
    expect(a.el.querySelector('app-palette input')!.getAttribute('aria-activedescendant')).toBe('pal-1');
  });

  it('say what was searched instead of a typing mistake', async () => {
    const a = await open('/json');
    await a.type('app-palette input', 'ntoes');
    expect(a.el.querySelector('app-palette .corrected')!.textContent).toBe('Showing results for: notes');
    expect(a.el.querySelector('app-palette [role=status]')!.textContent).toContain('Showing results for: notes. ');
    expect(a.el.querySelector('app-palette li b')!.textContent).toBe('notes');
    await a.type('app-palette input', 'theme');
    expect(a.el.querySelector('app-palette .corrected')).toBeNull();
  });

  it('"Open a file" opens the file picker, and the chosen file leads to its actions', async () => {
    const a = await open('/json');
    const picker = a.el.querySelector<HTMLInputElement>('app-palette input[type=file]')!;
    const click = vi.spyOn(picker, 'click').mockImplementation(() => undefined);
    await key(a, { key: 'k', ctrlKey: true });
    const row = Array.from(a.el.querySelectorAll<HTMLElement>('app-palette li')).find((l) => l.querySelector('.label')!.textContent === 'Open a file')!;
    row.click();
    expect(click).toHaveBeenCalledOnce();
    expect(a.el.querySelector<HTMLDialogElement>('app-palette dialog')!.open).toBe(false);
    expect(a.router.url).toBe('/json');
    Object.defineProperty(picker, 'files', { value: [new File(['x'], 'song.mp3')], configurable: true });
    picker.dispatchEvent(new Event('change'));
    await a.at('/open');
    expect(a.el.querySelector('main')!.textContent).toContain('song.mp3');
    // Again from there: the new file takes the place of the first one.
    Object.defineProperty(picker, 'files', { value: [new File(['x'], 'letter.pdf')], configurable: true });
    picker.dispatchEvent(new Event('change'));
    await vi.waitFor(async () => { await a.f.whenStable(); expect(a.el.querySelector('main')!.textContent).toContain('letter.pdf'); });
    expect(a.el.querySelector('main')!.textContent).not.toContain('song.mp3');
    expect(a.el.querySelectorAll('main button.tool').length).toBeGreaterThan(3);
  });
});

describe('recent actions', () => {
  const stored = () => localStorage.getItem('morph.recent-actions');

  it.each(['menu Enter', 'menu link', 'Ctrl+K'] as const)('%s remembers the job by its fixed name, never what was typed', async (name) => {
    const a = await open('/json');
    await a.via[name]('sign a pdf contract');
    await a.at('/pdf');
    expect(stored()).toBe('["pdf-sign"]');
  });

  it('an action of a file counts too, and never holds its name', async () => {
    const a = await open('/');
    pickFiles(a.el, new File(['x'], 'secret-name.mp3'));
    await a.at('/open');
    a.el.querySelectorAll<HTMLButtonElement>('main button.tool')[1].click();
    await a.at('/audio');
    expect(document.activeElement?.id).toBe('main');
    expect(stored()).toBe('["audio-speech"]');
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }, record.mock.calls])).not.toContain('secret');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
    await a.f.whenStable();
    expect(a.el.querySelector('app-palette li .label')!.textContent).toBe('Turn speech into text');
  });

  it('"Clear" is there for recent actions without recent tools too', async () => {
    localStorage.setItem('morph.recent-actions', '["pdf-sign"]');
    const a = await open('/');
    expect(Array.from(a.el.querySelectorAll('main ul.chips a'), (x) => x.getAttribute('href'))).toEqual(['/pdf']);
    Array.from(a.el.querySelectorAll<HTMLButtonElement>('main button')).find((b) => b.textContent === 'Clear')!.click();
    await a.f.whenStable();
    expect([stored(), a.el.querySelector('#rec-h')]).toEqual([null, null]);
  });

  it('the text typed in Ctrl+K is gone once it closes', async () => {
    const a = await open('/json');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
    await a.type('app-palette input', 'secret words');
    a.el.querySelector<HTMLDialogElement>('app-palette dialog')!.close();
    await vi.waitFor(async () => { await a.f.whenStable(); expect(a.el.querySelector<HTMLInputElement>('app-palette input')!.value).toBe(''); });
  });

  it('on the file page, another file takes the place of the first, and a tool with a text box gets the focus on the page too', async () => {
    const a = await open('/');
    pickFiles(a.el, new File(['x'], 'first.mp3'));
    await a.at('/open');
    pickFiles(a.el, new File(['{"a":1}'], 'second.json'));
    await vi.waitFor(async () => { await a.f.whenStable(); expect(a.el.querySelector('main')!.textContent).toContain('second.json'); });
    expect(a.el.querySelector('main')!.textContent).not.toContain('first.mp3');
    const row = a.el.querySelector<HTMLButtonElement>('main button.tool')!;
    row.focus();
    row.click();
    await a.at('/json');
    expect(document.activeElement?.id).toBe('main');
  });
});
