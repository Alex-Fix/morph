import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { CHROME_RUNTIME } from './core/extension/extension-bridge';
import { STORE_LISTING_URL } from './core/extension/extension-ids';
import { EXTENSION_TIP_KEY, GetExtension, LISTING_SHOWN, USER_AGENT_DATA } from './core/extension/get-extension';
import { I18n } from './core/i18n/i18n.service';

describe('menu entry of the browser extension', () => {
  beforeEach(() => {
    localStorage.removeItem(EXTENSION_TIP_KEY);
    Element.prototype.scrollIntoView ??= () => undefined; // jsdom has none; the palette calls it
  });
  afterEach(() => localStorage.removeItem(EXTENSION_TIP_KEY));

  function open(shown: boolean) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
        { provide: CHROME_RUNTIME, useValue: null },
        { provide: USER_AGENT_DATA, useValue: { brands: [{ brand: 'Chromium' }], mobile: false, platform: 'Windows' } },
        { provide: LISTING_SHOWN, useValue: shown },
      ],
    });
    const f = TestBed.createComponent(App);
    const link = () => { f.detectChanges(); return (f.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(`nav .foot a[href="${STORE_LISTING_URL}"]`); };
    return link;
  }

  it('links to the store in a new tab without an opener, and stays after the tile is dismissed', () => {
    const link = open(true);
    expect(link()!.textContent).toContain('Browser extension');
    expect(link()!.textContent).toContain('(opens in a new tab)');
    expect(link()!.target).toBe('_blank');
    expect(link()!.rel).toBe('noopener noreferrer');
    const get = TestBed.inject(GetExtension);
    get.dismiss();
    expect(get.tip()).toBe(false);
    expect(link()).not.toBeNull();
  });

  it('is not there while the listing is hidden', () => {
    expect(open(false)()).toBeNull();
  });
});

describe('language offer', () => {
  // Spec files share a worker's storage: a language another file left there would mean no offer.
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

  const open = async (languages: string[]) => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
    Element.prototype.scrollIntoView ??= () => undefined;
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } }, { provide: CHROME_RUNTIME, useValue: null }],
    });
    const f = TestBed.createComponent(App);
    await f.whenStable(); // the later parts have loaded
    return (f.nativeElement as HTMLElement).querySelector('app-language-offer');
  };

  it('makes the bar only when there is an offer', async () => {
    expect(await open(['pt-BR'])).not.toBeNull();
    TestBed.resetTestingModule();
    expect(await open(['en-US'])).toBeNull();
    TestBed.resetTestingModule();
    localStorage.setItem('morph.lang-offer', 'closed');
    expect(await open(['pt-BR'])).toBeNull();
  });
});

describe('menu search', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView ??= () => undefined;
  });
  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('finds tools by words of the translated card description', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
        { provide: CHROME_RUNTIME, useValue: null },
      ],
    });
    const f = TestBed.createComponent(App);
    const i18n = TestBed.inject(I18n);
    i18n.set('de');
    await vi.waitFor(() => expect(i18n.shown()).toBe('de'));
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const input = el.querySelector<HTMLInputElement>('input.menu-search')!;
    input.value = 'Stopp-Taste';
    input.dispatchEvent(new Event('input'));
    await f.whenStable();
    expect(Array.from(el.querySelectorAll('nav .group .row a.item'), (a) => a.getAttribute('href'))).toEqual(['/javascript', '/csharp', '/python']);
  });
});

describe('sidebar foot', () => {
  it('comes after the tool groups inside the scrolling menu, with language, theme and the links', () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
        { provide: CHROME_RUNTIME, useValue: null },
      ],
    });
    const f = TestBed.createComponent(App);
    f.detectChanges();
    const nav = (f.nativeElement as HTMLElement).querySelector('nav')!;
    const foot = nav.querySelector(':scope > .foot')!;
    expect(nav.lastElementChild).toBe(foot);
    expect(nav.querySelectorAll('.glabel').length).toBeGreaterThan(0);
    for (const sel of ['button.quick', 'app-language-picker select', 'app-theme-switch select', 'a[href="/offline"]', 'a[href="/shortcuts"]', 'a[href="/feedback"]', 'a[href="/privacy"]']) {
      expect(foot.querySelector(sel), sel).not.toBeNull();
    }
  });

  it('is never pinned over the tool list', async () => {
    const nodeFs = 'node:fs'; // dynamic so the browser tsconfig needs no node types
    const { readFileSync } = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync: (p: string, enc: string) => string };
    const scss = readFileSync('src/app/app.scss', 'utf8');
    const rules = scss.match(/[^{}]*\.foot\b[^{}]*\{[^{}]*\}/g) ?? [];
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) expect(rule).not.toMatch(/position:\s*(sticky|fixed|absolute)/);
  });
});
