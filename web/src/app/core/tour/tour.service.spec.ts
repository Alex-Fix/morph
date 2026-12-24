import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it, afterEach, beforeEach, vi } from 'vitest';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY } from 'rxjs';
import { App } from '../../app';
import { HomePage } from '../../pages/home/home-page';
import { CHROME_RUNTIME } from '../extension/extension-bridge';
import type { Lang } from '../i18n/i18n';
import { DICTS } from '../i18n/test-dicts';
import { buildIndex, find } from '../search/search';
import { TOOLS } from '../tools/tool-registry';
import { TourOverlay } from './tour';
import { BANNER_KEY, TOUR_KEY, TOUR_STEPS, TourService } from './tour.service';

const make = () => { TestBed.resetTestingModule(); TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] }); return TestBed.inject(TourService); };

describe('TourService invitation', () => {
  beforeEach(() => localStorage.clear());

  it('shows the invitation to a new visitor', () => {
    expect(make().showBanner()).toBe(true);
  });
  it('hides it for good once dismissed', () => {
    const s = make();
    s.dismissBanner();
    expect(s.showBanner()).toBe(false);
    expect(localStorage.getItem(BANNER_KEY)).toBe('dismissed');
    expect(make().showBanner()).toBe(false);
  });
  it('does not show it to someone who finished the tour', () => {
    localStorage.setItem(TOUR_KEY, 'done');
    expect(make().showBanner()).toBe(false);
  });
  it('ends the tour and remembers it when finished, and forgets on reset', async () => {
    const s = make();
    await s.start();
    expect(s.active()).toBe(true);
    for (let i = 0; i < s.steps.length; i++) await s.next();
    expect(s.active()).toBe(false);
    expect(s.finished()).toBe(true);
    s.reset();
    expect(s.finished()).toBe(false);
  });
  it('keeps the tour state when it is finished and remembers that in storage', async () => {
    const s = make();
    await s.start();
    for (let i = 0; i < s.steps.length; i++) await s.next();
    expect(localStorage.getItem(TOUR_KEY)).toBe('done');
    s.dismissBanner();
    s.reset();
    expect(s.showBanner()).toBe(false);
  });
  it('still works when storage is blocked', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    const s = make();
    expect(s.showBanner()).toBe(true);
    expect(() => s.dismissBanner()).not.toThrow();
    expect(s.showBanner()).toBe(false);
    get.mockRestore();
    set.mockRestore();
  });
});

describe('sidebar scroll position', () => {
  let nav: HTMLElement;
  beforeEach(() => {
    localStorage.clear();
    nav = document.createElement('nav');
    nav.id = 'tools-nav';
    document.body.append(nav);
    nav.scrollTop = 40;
  });
  afterEach(() => { nav.remove(); localStorage.clear(); });

  it('is restored after Finish', async () => {
    const s = make();
    await s.start();
    nav.scrollTop = 500; // a step scrolled to its target
    for (let i = 0; i < s.steps.length; i++) await s.next();
    expect(s.active()).toBe(false);
    expect(nav.scrollTop).toBe(40);
  });
  it.each(['Skip', 'Esc'])('is restored after %s', async (how) => {
    const s = make();
    const f = TestBed.createComponent(TourOverlay);
    await s.start();
    await f.whenStable();
    nav.scrollTop = 500;
    if (how === 'Skip') (f.nativeElement as HTMLElement).querySelector<HTMLElement>('.link')!.click();
    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(s.active()).toBe(false);
    expect(nav.scrollTop).toBe(40);
  });
  it('is the one from before the first start when the tour is started again while it runs', async () => {
    const s = make();
    await s.start();
    nav.scrollTop = 500;
    await s.start();
    s.stop(false);
    expect(nav.scrollTop).toBe(40);
  });
});

describe('tour targets', () => {
  it('each exist on the rendered home page, so no step loses its highlight', async () => {
    localStorage.setItem(TOUR_KEY, 'done'); // no welcome dialog
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '', component: HomePage }]),
        { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
        { provide: CHROME_RUNTIME, useValue: null },
      ],
    });
    const f = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/');
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const missing = TOUR_STEPS.flatMap((s) => s.targets).filter((t) => !el.querySelector(t));
    // Only listed while a menu group is open; the group button after it takes over.
    expect(missing).toEqual(['#tools-nav .star']);
    const card = TOUR_STEPS.find((s) => s.title === 'Open any tool')!.targets[0];
    expect(el.querySelector(card)!.getAttribute('href')).toBe(`/${TOOLS[0].id}`);
    localStorage.clear();
  });
});

describe('search step', () => {
  it('gives examples that find the job, in every language', () => {
    const text = TOUR_STEPS[0].text;
    for (const lang of ['en', ...Object.keys(DICTS)] as Lang[]) {
      const say = (s: string) => DICTS[lang]?.[s] ?? s;
      const examples = [...say(text).matchAll(/["“„«]\s?(.+?)\s?["”“»]/g)].map((m) => m[1]);
      const index = buildIndex(say);
      expect(examples.map((q) => find(index, q, { recent: [], favorites: [] }).jobs[0]?.id), lang).toEqual(['pdf-sign', 'photo-resize']);
    }
  });
  it('does not ask for a key that a phone does not have', () => {
    for (const lang of ['en', ...Object.keys(DICTS)] as Lang[]) {
      expect(TOUR_STEPS.map((s) => DICTS[lang]?.[s.text] ?? s.text).filter((t) => /\b(Tab|Esc|Enter|Ctrl)\b/.test(t)), lang).toEqual([]);
    }
  });
});
