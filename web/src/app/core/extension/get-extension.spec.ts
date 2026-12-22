import { PlatformLocation } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { OpenPage } from '../../pages/open/open-page';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHROME_RUNTIME, ChromeRuntime } from './extension-bridge';
import { EXTENSION_IDS, STORE_LISTING_LIVE } from './extension-ids';
import { EXTENSION_TIP_KEY, GetExtension, LISTING_SHOWN, USER_AGENT_DATA, UserAgentData, holdsSharedText, isDesktopChromium, listingShown } from './get-extension';

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const CHROME: UserAgentData = { brands: [{ brand: 'Not=A?Brand' }, { brand: 'Chromium' }, { brand: 'Google Chrome' }], mobile: false, platform: 'Windows' };

function make(o: { runtime?: ChromeRuntime | null; ua?: UserAgentData | null; shown?: boolean; url?: string } = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '', children: [] }, { path: 'open', component: OpenPage }, { path: 'other', children: [] }]),
      { provide: CHROME_RUNTIME, useValue: o.runtime ?? null },
      { provide: EXTENSION_IDS, useValue: [A, B] },
      { provide: USER_AGENT_DATA, useValue: o.ua === undefined ? CHROME : o.ua },
      { provide: LISTING_SHOWN, useValue: o.shown ?? true },
    ],
  });
  if (o.url) TestBed.inject(PlatformLocation).replaceState(null, '', o.url); // the address the page was loaded with
  return TestBed.inject(GetExtension);
}
const flush = () => new Promise((r) => setTimeout(r));
/** Opens a page and waits until the router is idle again. */
const go = async (url: string) => { await TestBed.inject(Router).navigateByUrl(url); await flush(); await flush(); };

beforeEach(() => localStorage.removeItem(EXTENSION_TIP_KEY));
afterEach(() => localStorage.removeItem(EXTENSION_TIP_KEY));

describe('isDesktopChromium', () => {
  it('accepts Chromium browsers on a computer', () => {
    for (const platform of ['Windows', 'macOS', 'Linux', 'Chrome OS', 'Chromium OS']) expect(isDesktopChromium({ ...CHROME, platform }), platform).toBe(true);
    expect(isDesktopChromium({ ...CHROME, brands: [{ brand: 'Chromium' }, { brand: 'Microsoft Edge' }] })).toBe(true);
  });
  it('refuses phones, tablets, other browsers and missing data', () => {
    expect(isDesktopChromium(null)).toBe(false);
    expect(isDesktopChromium({})).toBe(false);
    expect(isDesktopChromium({ ...CHROME, mobile: true })).toBe(false);
    expect(isDesktopChromium({ ...CHROME, mobile: undefined })).toBe(false);
    expect(isDesktopChromium({ ...CHROME, platform: 'Android' })).toBe(false);
    expect(isDesktopChromium({ ...CHROME, platform: '' })).toBe(false);
    expect(isDesktopChromium({ ...CHROME, brands: [{ brand: 'Other' }] })).toBe(false);
  });
});

describe('listingShown', () => {
  it('follows the flag in production and ignores it in development', () => {
    expect(listingShown(false, false)).toBe(false);
    expect(listingShown(false, true)).toBe(true);
    expect(listingShown(true, false)).toBe(true);
    expect(listingShown(false)).toBe(STORE_LISTING_LIVE);
  });
});

describe('holdsSharedText', () => {
  it('sees only the filled share parameters', () => {
    for (const s of ['?text=a', '?url=https%3A%2F%2Fa.b', '?title=a', '?x=1&text=a']) expect(holdsSharedText(s), s).toBe(true);
    for (const s of ['', '?text=', '?x=1', '?context=a']) expect(holdsSharedText(s), s).toBe(false);
  });
});

describe('GetExtension', () => {
  it('knows at once that there is no extension when chrome.runtime is missing', () => {
    const g = make();
    expect(g.presence()).toBe('absent');
    expect(g.offered()).toBe(true);
    expect(g.tip()).toBe(true);
  });

  it('offers nothing, and asks nothing, while the listing is hidden or on another kind of browser', () => {
    const sendMessage = vi.fn();
    for (const o of [{ shown: false }, { ua: null }, { ua: { ...CHROME, mobile: true } }]) {
      const g = make({ runtime: { sendMessage }, ...o });
      expect(g.offered()).toBe(false);
      expect(g.tip()).toBe(false);
      TestBed.resetTestingModule();
    }
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('sends only a content-free ping and hides everything when one extension answers, even with unsupported', async () => {
    const runtime: ChromeRuntime = {
      sendMessage: vi.fn((id: string, _m: unknown, cb: (r?: unknown) => void) => {
        runtime.lastError = id === A ? { message: 'none' } : undefined;
        cb(id === A ? undefined : { ok: false, v: 1, error: 'unsupported' });
      }),
    };
    const g = make({ runtime });
    expect(g.presence()).toBe('unknown');
    expect(g.offered()).toBe(false);
    await go('/');
    expect(g.presence()).toBe('present');
    expect(g.offered()).toBe(false);
    expect(g.tip()).toBe(false);
    expect(vi.mocked(runtime.sendMessage).mock.calls.map((c) => [c[0], c[1]])).toEqual([[A, { v: 1, type: 'morph.ping' }], [B, { v: 1, type: 'morph.ping' }]]);
  });

  it('asks nothing before the first page has opened, then once per page load', async () => {
    const sendMessage = vi.fn((_i: string, _m: unknown, cb: (r?: unknown) => void) => cb(undefined));
    const g = make({ runtime: { sendMessage } });
    await flush();
    expect(sendMessage).not.toHaveBeenCalled();
    expect(g.presence()).toBe('unknown');
    await go('/');
    await go('/other');
    expect(sendMessage).toHaveBeenCalledTimes(2); // one for each accepted id
  });

  it('waits until the Open page has taken shared text out of the address', async () => {
    const seen: string[] = [];
    const g = make({ runtime: { sendMessage: (_i, _m, cb) => { seen.push(TestBed.inject(PlatformLocation).search); cb(undefined); } }, url: '/open?text=my%20secret&title=note' });
    const urls: string[] = [];
    TestBed.inject(Router).events.subscribe(() => urls.push(TestBed.inject(PlatformLocation).search));
    await RouterTestingHarness.create('/open?text=my%20secret&title=note');
    await flush();
    await flush();
    expect(urls.some((u) => u.includes('secret'))).toBe(true); // the text really was in the address
    expect(g.presence()).toBe('absent');
    expect(seen).toEqual(['', '']);
  });

  it('asks nothing while a page keeps shared text in the address', async () => {
    const sendMessage = vi.fn();
    make({ runtime: { sendMessage } });
    await go('/other?text=my%20secret');
    expect(sendMessage).not.toHaveBeenCalled();
    await go('/other');
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it('treats an error or a malformed answer as absent', async () => {
    for (const answer of [undefined, null, 'yes', {}, { ok: true }, { v: 1 }, { v: 2, ok: true }]) {
      const g = make({ runtime: { sendMessage: (_i, _m, cb) => cb(answer) } });
      await go('/');
      expect(g.presence(), JSON.stringify(answer)).toBe('absent');
      TestBed.resetTestingModule();
    }
  });

  it('gives up after 8 seconds without an answer', async () => {
    vi.useFakeTimers();
    try {
      const g = make({ runtime: { sendMessage: () => undefined } });
      await TestBed.inject(Router).navigateByUrl('/');
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(7999);
      expect(g.presence()).toBe('unknown');
      await vi.advanceTimersByTimeAsync(1);
      expect(g.presence()).toBe('absent');
    } finally {
      vi.useRealTimers();
    }
  });

  it('says present as soon as one id answers, without waiting for a silent one', async () => {
    const g = make({ runtime: { sendMessage: (id, _m, cb) => { if (id === B) cb({ ok: true, v: 1 }); } } });
    await go('/');
    expect(g.presence()).toBe('present');
  });

  it('treats a sendMessage that throws as absent', async () => {
    const g = make({ runtime: { sendMessage: () => { throw new Error('context invalidated'); } } });
    await go('/');
    expect(g.presence()).toBe('absent');
  });

  it('stores nothing about the check or its answer', async () => {
    for (const answer of [undefined, { ok: false, v: 1, error: 'unsupported' }]) {
      localStorage.clear();
      sessionStorage.clear();
      make({ runtime: { sendMessage: (_i, _m, cb) => cb(answer) } });
      await go('/');
      expect([localStorage.length, sessionStorage.length], JSON.stringify(answer)).toEqual([0, 0]);
      TestBed.resetTestingModule();
    }
  });

  it('hides the tip for this page load when storage is blocked', () => {
    const blocked = () => { throw new DOMException('blocked', 'SecurityError'); };
    const spies = [vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked), vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked)];
    try {
      const g = make();
      expect(g.tip()).toBe(true);
      g.dismiss();
      g.dismiss();
      expect(g.tip()).toBe(false);
      expect(g.offered()).toBe(true);
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
  });

  it('keeps the menu entry after the tip is dismissed, and remembers it', () => {
    const g = make();
    g.dismiss();
    expect(g.tip()).toBe(false);
    expect(g.offered()).toBe(true);
    expect(localStorage.getItem('morph.extension-tip')).toBe('dismissed');
    TestBed.resetTestingModule();
    expect(make().tip()).toBe(false);
  });
});
