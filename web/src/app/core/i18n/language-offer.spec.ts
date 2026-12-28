import { DOCUMENT } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OfflineService } from '../offline/offline.service';
import { TourService } from '../tour/tour.service';
import { AppUpdate } from '../update/app-update';
import { FileHandoff } from '../files/file-handoff';
import { Handoff } from '../handoff/handoff';
import { LANGS, LANG_KEY, LANG_OFFER_KEY, Lang, readChoice } from './i18n';
import { I18n } from './i18n.service';
import { watchIntake } from './offer-guard';
import { LanguageOffer, OFFER_TEXTS } from './language-offer';

const clear = () => { for (const s of [localStorage, sessionStorage]) { s.removeItem(LANG_KEY); s.removeItem(LANG_OFFER_KEY); } };

describe('language offer in I18n', () => {
  beforeEach(clear);
  afterEach(clear);

  const at = (pathname: string, languages: string[]) => {
    const assign = vi.fn();
    const win = { location: { pathname, search: '?a=1', hash: '#b', assign }, navigator: { languages, language: languages[0] }, addEventListener: () => undefined };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: win, documentElement: {} } }] });
    return { i18n: TestBed.inject(I18n), assign };
  };

  it('stays on the page opened and offers the browser language', () => {
    const { i18n, assign } = at('/json', ['pt-BR', 'pt']);
    expect(i18n.lang()).toBe('en');
    expect(i18n.offer()).toBe('pt');
    expect(assign).not.toHaveBeenCalled();
  });

  it('opens the same page in that language and remembers it', () => {
    const { i18n, assign } = at('/json', ['pt-BR']);
    i18n.switchTo('pt');
    expect(assign).toHaveBeenCalledWith('/pt/json?a=1#b');
    expect(localStorage.getItem(LANG_KEY)).toBe('pt');
    expect(i18n.offer()).toBeNull();
    expect(at('/json', ['de']).i18n.offer()).toBeNull();
  });

  it('goes from a translated page to English', () => {
    const { i18n, assign } = at('/pl/json', ['en-US']);
    expect(i18n.offer()).toBe('en');
    i18n.switchTo('en');
    expect(assign).toHaveBeenCalledWith('/json?a=1#b');
    expect(localStorage.getItem(LANG_KEY)).toBe('en');
  });

  it('does not come back once closed, and closing is not a choice of language', () => {
    at('/json', ['pt-BR']).i18n.closeOffer();
    expect(localStorage.getItem(LANG_KEY)).toBeNull();
    expect(at('/json', ['pt-BR']).i18n.offer()).toBeNull();
    expect(at('/pl/json', ['pt-BR']).i18n.offer()).toBeNull();
  });

  it('shows the Open page in the browser language, or in English once the offer was closed', () => {
    const open = at('/open', ['pt-BR']).i18n;
    expect(open.lang()).toBe('pt');
    expect(open.offer()).toBeNull();
    localStorage.setItem(LANG_OFFER_KEY, 'closed');
    expect(at('/open', ['pt-BR']).i18n.lang()).toBe('en');
  });
});

describe('blocked storage', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  beforeEach(clear);
  afterEach(() => { vi.unstubAllGlobals(); clear(); });

  it('reads the session copy when only permanent storage is blocked', () => {
    vi.stubGlobal('localStorage', blocked);
    expect(readChoice(LANG_KEY)).toBeNull();
    sessionStorage.setItem(LANG_KEY, 'pt');
    expect(readChoice(LANG_KEY)).toBe('pt');
  });

  it('closes the offer for this page when nothing can be kept', () => {
    vi.stubGlobal('localStorage', blocked);
    vi.stubGlobal('sessionStorage', blocked);
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['pt-BR']);
    expect(readChoice(LANG_KEY)).toBeNull();
    TestBed.resetTestingModule();
    const i18n = TestBed.inject(I18n);
    expect(i18n.offer()).toBe('pt');
    i18n.closeOffer();
    expect(i18n.offer()).toBeNull();
    vi.restoreAllMocks();
  });
});

describe('language offer bar', () => {
  const offer = signal<Lang | null>('pt');
  const i18n = { offer, switchTo: vi.fn(), closeOffer: vi.fn(() => offer.set(null)) };
  const update = { ready: signal(false), broken: signal(false) };
  const offline = { online: signal(true) };
  const tour = { active: signal(false), failed: signal(false) };

  beforeEach(() => {
    vi.useFakeTimers();
    offer.set('pt');
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: I18n, useValue: i18n }, { provide: AppUpdate, useValue: update }, { provide: OfflineService, useValue: offline }, { provide: TourService, useValue: tour },
      ],
    });
  });
  afterEach(() => { vi.useRealTimers(); document.getElementById('main')?.remove(); });

  const open = () => {
    TestBed.runInInjectionContext(watchIntake); // the app does this
    const f = TestBed.createComponent(LanguageOffer);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { el, bar: () => { f.detectChanges(); return el.querySelector<HTMLElement>('.bar'); } };
  };
  const shown = () => { const o = open(); vi.advanceTimersByTime(100); return o; };

  it('has its words in every language', () => {
    expect(Object.keys(OFFER_TEXTS).sort()).toEqual(LANGS.map((l) => l.id).sort());
    expect(new Set(Object.values(OFFER_TEXTS).map((t) => t.view)).size).toBe(LANGS.length);
    expect(new Set(Object.values(OFFER_TEXTS).map((t) => t.close)).size).toBe(LANGS.length);
  });

  it('fills its live region a moment later, in the language it offers', () => {
    const { el, bar } = open();
    expect(el.getAttribute('role')).toBe('status');
    expect(bar()).toBeNull();
    vi.advanceTimersByTime(100);
    expect(bar()!.lang).toBe('pt');
    expect(bar()!.hasAttribute('data-nosnippet')).toBe(true);
    expect(bar()!.textContent.trim()).toBe('Ver em português');
    expect(bar()!.querySelector('.x')!.getAttribute('aria-label')).toBe('Fechar');
  });

  it('switches to the language offered', () => {
    shown().bar()!.querySelector<HTMLButtonElement>('.view')!.click();
    expect(i18n.switchTo).toHaveBeenCalledWith('pt');
  });

  it('closes and leaves the focus in the page', () => {
    const main = document.createElement('main');
    main.id = 'main';
    main.tabIndex = -1;
    document.body.append(main);
    const { bar } = shown();
    bar()!.querySelector<HTMLButtonElement>('.x')!.click();
    expect(i18n.closeOffer).toHaveBeenCalled();
    expect(bar()).toBeNull();
    expect(document.activeElement).toBe(main);
  });

  it('makes room for an update message, the offline message, the tour and its error', () => {
    const { bar } = shown();
    for (const [s, busy] of [[update.ready, true], [update.broken, true], [offline.online, false], [tour.active, true], [tour.failed, true]] as const) {
      s.set(busy);
      expect(bar()).toBeNull();
      s.set(!busy);
      expect(bar()).not.toBeNull();
    }
  });

  it('keeps the focus of the page clear of it, only while it is there', () => {
    const { bar } = shown();
    bar();
    expect(document.documentElement.style.scrollPaddingBottom).toBe('32px'); // jsdom has no heights
    offer.set(null);
    expect(bar()).toBeNull();
    expect(document.documentElement.style.scrollPaddingBottom).toBe('');
  });

  it('stays away once a file or text has come in', () => {
    const drop = (type: string, files: unknown[]) => Object.assign(new Event(type, { bubbles: true }), { dataTransfer: { files } });
    const given: [string, () => void][] = [
      ['hold', () => TestBed.inject(FileHandoff).hold([new File(['{}'], 'a.json')])],
      ['text', () => void TestBed.inject(Handoff).deliver('{}', { tool: 'json' })],
      ['drop', () => document.body.dispatchEvent(drop('drop', [new File([''], 'a')]))],
      ['paste', () => document.body.dispatchEvent(new Event('paste', { bubbles: true }))],
      ['choose', () => { const el = document.createElement('input'); Object.defineProperty(el, 'files', { value: [new File([''], 'a')] }); document.body.append(el); el.dispatchEvent(new Event('change', { bubbles: true })); el.remove(); }],
    ];
    const providers = [provideRouter([{ path: '**', children: [] }]), { provide: I18n, useValue: i18n }, { provide: AppUpdate, useValue: update }, { provide: OfflineService, useValue: offline }, { provide: TourService, useValue: tour }];
    for (const [name, act] of given) {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers });
      const { bar } = shown();
      document.body.dispatchEvent(drop('drop', []));
      document.body.dispatchEvent(new Event('change', { bubbles: true }));
      expect(bar(), name).not.toBeNull();
      act();
      expect(bar(), name).toBeNull();
    }
  });

  it('stays away once the Open page was visited', async () => {
    const { bar } = shown();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/openapi');
    expect(bar()).not.toBeNull();
    await router.navigateByUrl('/open?text=x');
    expect(bar()).toBeNull();
    await router.navigateByUrl('/json');
    expect(bar()).toBeNull();
  });
});
