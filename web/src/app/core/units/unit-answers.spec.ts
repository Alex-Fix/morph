import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { CHROME_RUNTIME } from '../extension/extension-bridge';
import { Lang } from '../i18n/i18n';
import { I18n } from '../i18n/i18n.service';
import { StatsService } from '../stats/stats.service';

const record = vi.fn(() => Promise.resolve());
const TEXT = '10 km = 6.213711922 mi';

async function start(url = '/', lang: Lang = 'en') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
      { provide: CHROME_RUNTIME, useValue: null },
      { provide: StatsService, useValue: { start: vi.fn(), record, enabled: () => true } },
    ],
  });
  TestBed.inject(I18n).set(lang);
  await vi.waitFor(() => expect(TestBed.inject(I18n).shown()).toBe(lang));
  const f = TestBed.createComponent(App);
  const el = f.nativeElement as HTMLElement;
  document.body.append(el);
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  await f.whenStable();
  const until = (check: () => void) => vi.waitFor(async () => { await f.whenStable(); check(); }, { timeout: 8000, interval: 20 });
  /** Without waiting: the next key can come before the units have loaded. */
  const put = (selector: string, q: string) => { const i = el.querySelector<HTMLInputElement>(selector)!; i.value = q; i.dispatchEvent(new Event('input')); };
  const type = async (selector: string, q: string) => { put(selector, q); await f.whenStable(); };
  const key = (selector: string, k: string) => el.querySelector(selector)!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const quick = async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); await f.whenStable(); };
  /** What the converter is filled in with. */
  const converter = () => {
    const page = el.querySelector('app-utils-page');
    return page && [page.querySelector<HTMLInputElement>('input[type=number]')!.value, ...Array.from(page.querySelectorAll('select'), (s) => s.value), page.querySelector('.value')!.textContent];
  };
  return { f, el, router, until, put, type, key, quick, converter };
}

const HOME = 'input.search', MENU = 'input.menu-search', QUICK = 'app-palette input';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  record.mockClear();
  Element.prototype.scrollIntoView ??= () => undefined;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => {
  document.querySelectorAll('app-root, div[id^=root]').forEach((e) => e.remove());
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('the answer to "10 km in miles"', () => {
  it('stands first on the home page, in the menu and in Ctrl+K, and status lines read it out', async () => {
    const a = await start();
    await a.quick();
    for (const s of [HOME, MENU, QUICK]) a.put(s, '10 km in miles');
    await a.until(() => expect(a.el.querySelector('.found app-job-links button b')?.textContent).toBe(TEXT));
    expect(a.el.querySelector('.found app-job-links button .enter')).not.toBeNull();
    expect(a.el.querySelectorAll('main .enter').length).toBe(1);
    expect(a.el.querySelector('.found [role=status]')!.textContent).toContain(`${TEXT}. `);
    expect(a.el.querySelector('main .none')).toBeNull();
    expect(a.el.querySelector('nav app-job-links button b')!.textContent).toBe(TEXT);
    expect(a.el.querySelector('nav [role=status]')!.textContent).toContain(TEXT);
    expect(a.el.querySelector('nav .no-match')).toBeNull();
    const row = a.el.querySelector('app-palette li')!;
    expect([row.querySelector('.kind')!.textContent, row.querySelector('.label')!.textContent, row.querySelector('.hint')!.textContent]).toEqual(['Answer', TEXT, 'Unit converter']);
    expect(row.getAttribute('aria-selected')).toBe('true');
    expect(a.el.querySelector('app-palette [role=status]')!.textContent).toContain(`${TEXT}. `);
  });

  it('leaves the jobs and tools below it as they are, and is not there for other searches', async () => {
    const a = await start();
    const links = () => Array.from(a.el.querySelectorAll('main .found a, main .grid a.card'), (x) => x.getAttribute('href'));
    await a.type(HOME, 'km miles');
    const before = links();
    expect(before.length).toBeGreaterThan(1);
    await a.type(HOME, '10 km');
    await a.until(() => expect(a.el.querySelector('main app-job-links button')).not.toBeNull());
    await a.type(HOME, 'km miles');
    expect(links()).toEqual(before);
    for (const q of ['json', 'mp3 to wav', '10 kmm in milse']) {
      await a.type(HOME, q);
      expect(a.el.querySelector('main app-job-links button'), q).toBeNull();
    }
  });

  it.each([['home', HOME], ['menu', MENU], ['Ctrl+K', QUICK]] as const)('%s: Enter opens the converter filled in, also before the units have loaded', async (_, box) => {
    const a = await start();
    if (box === QUICK) await a.quick();
    a.put(box, '12,5 kg in ounces');
    a.key(box, 'Enter');
    await a.until(() => expect(a.converter()).toEqual(['12.5', 'kg', 'oz', '440.9245244']));
    expect(a.router.url).toBe('/utils');
    await a.until(() => expect(document.activeElement?.id).toBe('main'));
    expect(a.el.querySelector<HTMLDialogElement>('app-palette dialog')!.open).toBe(false);
  });

  it.each([['home', HOME, '.found app-job-links button'], ['menu', MENU, 'nav app-job-links button'], ['Ctrl+K', QUICK, 'app-palette li']] as const)('%s: so does a click', async (_, box, row) => {
    const a = await start();
    if (box === QUICK) await a.quick();
    await a.type(box, '10 km in miles');
    await a.until(() => expect(a.el.querySelector(row)!.textContent).toContain(TEXT));
    a.el.querySelector<HTMLElement>(row)!.click();
    await a.until(() => expect(a.converter()).toEqual(['10', 'km', 'mi', '6.213711922']));
    if (box !== HOME) expect(a.el.querySelector<HTMLInputElement>(box)!.value).toBe('');
    await a.until(() => expect(document.activeElement?.id).toBe('main'));
  });

  it('fills in a converter that is already open, on whatever tab', async () => {
    const a = await start('/utils?do=password');
    await a.until(() => expect(a.router.url).toBe('/utils'));
    await a.quick();
    await a.type(QUICK, '72 °F in °C');
    await a.until(() => expect(a.el.querySelector('app-palette li')!.textContent).toContain('22.22222222 °C'));
    a.key(QUICK, 'Enter');
    await a.until(() => expect(a.converter()).toEqual(['72', 'F', 'C', '22.22222222']));
  });

  it.each([['menu', MENU], ['Ctrl+K', QUICK]] as const)('%s: keeps the text when the converter cannot be opened', async (_, box) => {
    const a = await start();
    if (box === QUICK) await a.quick();
    await a.type(box, '10 km in miles');
    await a.until(() => expect(a.el.querySelector('app-palette li, nav app-job-links button')).not.toBeNull());
    vi.spyOn(a.router, 'navigate').mockRejectedValue(new Error('offline'));
    a.key(box, 'Enter');
    await new Promise((f) => setTimeout(f, 20));
    await a.f.whenStable();
    expect(a.el.querySelector<HTMLInputElement>(box)!.value).toBe('10 km in miles');
    if (box === MENU) expect(a.el.querySelector('nav app-job-links [role=alert]')!.textContent).toContain('could not be opened');
    else {
      expect(a.el.querySelector<HTMLDialogElement>('app-palette dialog')!.open).toBe(true);
      expect(a.el.querySelector('app-palette .problem')!.textContent).toContain('could not be opened');
    }
  });

  it.each([['home', HOME], ['menu', MENU]] as const)('%s: Enter opens nothing when something else is typed while the units load', async (_, box) => {
    const a = await start();
    a.put(box, '10 km');
    a.key(box, 'Enter');
    a.put(box, '10 kg');
    await a.until(() => expect(a.el.querySelector(box === HOME ? '.found app-job-links b' : 'nav app-job-links b')?.textContent).toContain('10 kg'));
    expect(a.router.url).toBe('/');
  });

  it('every other result of the menu takes the focus to the page too', async () => {
    const a = await start();
    await a.type(MENU, 'sign a pdf');
    a.el.querySelector<HTMLElement>(MENU)!.focus();
    a.key(MENU, 'Enter');
    await a.until(() => expect([a.router.url, document.activeElement?.id]).toEqual(['/pdf', 'main']));
  });

  it('the status line has one full stop after a message', async () => {
    const a = await start();
    await a.type(HOME, '-300 C in F');
    await a.until(() => expect(a.el.querySelector('.found [role=status]')!.textContent).toMatch(/^-300 °C: That is below absolute zero\.( \d.*)?$/));
  });

  it('the menu keeps the text when Enter comes before the units and nothing is found', async () => {
    const a = await start();
    a.put(MENU, '10 zzzz');
    a.key(MENU, 'Enter');
    await a.until(() => expect(a.el.querySelector('nav .no-match')).not.toBeNull());
    expect(a.el.querySelector<HTMLInputElement>(MENU)!.value).toBe('10 zzzz');
  });

  it('understands the language shown', async () => {
    const a = await start('/', 'de');
    await a.type(HOME, '1.000 km in Meilen');
    await a.until(() => expect(a.el.querySelector('.found app-job-links button b')?.textContent).toBe('1000 km = 621.3711922 mi'));
  });

  it('keeps what was typed out of the address, history, storage and stats', async () => {
    const a = await start();
    const push = vi.spyOn(TestBed.inject(Location), 'go');
    const replace = vi.spyOn(TestBed.inject(Location), 'replaceState');
    a.put(HOME, '98765 km in miles');
    a.key(HOME, 'Enter');
    await a.until(() => expect(a.converter()?.[0]).toBe('98765'));
    expect(push).toHaveBeenCalled();
    expect(JSON.stringify([push.mock.calls, replace.mock.calls, location.href, history.state, { ...localStorage }, { ...sessionStorage }, record.mock.calls])).not.toMatch(/98765|miles/);
  });

  it('Enter that confirms IME text opens nothing', async () => {
    const a = await start();
    a.put(HOME, '10 km');
    a.el.querySelector(HOME)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
    await a.f.whenStable();
    expect(a.router.url).toBe('/');
  });
});
