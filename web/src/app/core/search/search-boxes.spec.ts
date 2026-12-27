import { Location } from '@angular/common';
import { getDebugNode } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { EMPTY } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { HomePage } from '../../pages/home/home-page';
import { CHROME_RUNTIME } from '../extension/extension-bridge';
import { LANGS, Lang } from '../i18n/i18n';
import { I18n } from '../i18n/i18n.service';
import { StatsService } from '../stats/stats.service';
import { PHRASES } from './test-phrases';
import { TABS, TabTool, tabList } from './tabs';

const record = vi.fn(() => Promise.resolve());

async function setup(lang: Lang, withRoutes = false) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(withRoutes ? routes : []),
      { provide: SwUpdate, useValue: { isEnabled: false, versionUpdates: EMPTY, unrecoverable: EMPTY } },
      { provide: CHROME_RUNTIME, useValue: null },
      { provide: StatsService, useValue: { start: vi.fn(), record, enabled: () => true } },
    ],
  });
  const i18n = TestBed.inject(I18n);
  i18n.set(lang);
  await vi.waitFor(() => expect(i18n.shown()).toBe(lang));
}

const type = (root: HTMLElement, selector: string, q: string) => {
  const input = root.querySelector<HTMLInputElement>(selector)!;
  input.value = q;
  input.dispatchEvent(new Event('input'));
};
const hrefs = (root: Element, selector: string) => Array.from(root.querySelectorAll(selector), (a) => a.getAttribute('href')!);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  record.mockClear();
  Element.prototype.scrollIntoView ??= () => undefined;
  // The welcome dialog opens after a moment, which a slow test reaches.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); };
});
afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('the three search boxes', () => {
  it.each(LANGS.map((l) => l.id))('%s: show the same jobs and tools in the same order', async (lang) => {
    await setup(lang);
    const app = TestBed.createComponent(App);
    const home = TestBed.createComponent(HomePage);
    const [a, h] = [app.nativeElement as HTMLElement, home.nativeElement as HTMLElement];
    await app.whenStable();
    await home.whenStable();
    // The rows of Ctrl+K have no links, so their addresses come from the component.
    const palette = getDebugNode(a.querySelector('app-palette')!)!.componentInstance as { results(): { kind: string; url?: string }[] };
    const urls = (kind: string) => palette.results().filter((r) => r.kind === kind).map((r) => r.url);
    for (const [l, phrase] of PHRASES) {
      if (l !== lang) continue;
      type(a, 'input.menu-search', phrase);
      type(a, 'app-palette input', phrase);
      type(h, 'input.search', phrase);
      await app.whenStable();
      await home.whenStable();
      const jobs = hrefs(h, 'app-job-links a');
      const tools = hrefs(h, '.grid a.card');
      expect(jobs.length + tools.length, phrase).toBeGreaterThan(0);
      expect(hrefs(a, 'nav app-job-links a'), phrase).toEqual(jobs);
      expect(hrefs(a, 'nav .group a.item'), phrase).toEqual(tools);
      expect(urls('Job'), phrase).toEqual(jobs);
      expect(urls('Tool'), phrase).toEqual(tools.slice(0, 12 - jobs.length));
    }
  });

  it('say how many job links there are, and show none for an empty box', async () => {
    await setup('en');
    const f = TestBed.createComponent(HomePage);
    const el = f.nativeElement as HTMLElement;
    await f.whenStable();
    expect(el.querySelector('app-job-links')).toBeNull();
    type(el, 'input.search', 'word to pdf');
    await f.whenStable();
    expect(el.querySelector('[role=status]')!.textContent!.trim()).toMatch(/^2 job links, \d+ tools$/);
    const list = el.querySelector('app-job-links ul')!;
    expect(el.querySelector(`#${list.getAttribute('aria-labelledby')}`)!.textContent).toBe('Go straight to');
    type(el, 'input.search', '');
    await f.whenStable();
    expect(el.querySelector('app-job-links')).toBeNull();
  });
});

describe('menu', () => {
  it('keeps one status element, and only its text changes', async () => {
    await setup('en');
    const f = TestBed.createComponent(App);
    const el = f.nativeElement as HTMLElement;
    await f.whenStable();
    const status = el.querySelector('nav [role=status]')!;
    expect(status.textContent).toBe('');
    for (const [q, text] of [['word to pdf', /^2 job links, \d+ tools$/], ['zzzz', /^No tool matches "zzzz"\.$/], ['qr', /^1 tool$/], ['', /^$/]] as const) {
      type(el, 'input.menu-search', q);
      await f.whenStable();
      expect(el.querySelectorAll('nav [role=status]').length).toBe(1);
      expect(el.querySelector('nav [role=status]')).toBe(status);
      expect(status.textContent, q).toMatch(text);
    }
  });

  it('Enter opens the job, or the first tool when there is no job; Escape clears', async () => {
    await setup('en');
    const f = TestBed.createComponent(App);
    const el = f.nativeElement as HTMLElement;
    await f.whenStable();
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const press = async (q: string, key: string) => {
      type(el, 'input.menu-search', q);
      await f.whenStable();
      el.querySelector('input.menu-search')!.dispatchEvent(new KeyboardEvent('keydown', { key }));
      await f.whenStable();
    };
    await press('sign a pdf', 'Enter');
    expect(go).toHaveBeenLastCalledWith('/pdf?do=sign', { replaceUrl: false });
    await press('pdf', 'Enter');
    expect(go).toHaveBeenLastCalledWith('/pdf', { replaceUrl: false });
    await press('zzzz', 'Enter');
    expect(go).toHaveBeenCalledTimes(2);
    await press('sign', 'Escape');
    expect(el.querySelector<HTMLInputElement>('input.menu-search')!.value).toBe('');
    expect(el.querySelector('nav app-job-links')).toBeNull();
  });
});

describe('Ctrl+K', () => {
  it('marks job rows and keeps the kind in the name of every row', async () => {
    await setup('en');
    const f = TestBed.createComponent(App);
    const el = f.nativeElement as HTMLElement;
    await f.whenStable();
    type(el, 'app-palette input', 'sign a pdf');
    await f.whenStable();
    const rows = Array.from(el.querySelectorAll('app-palette li'));
    expect(rows[0].classList).toContain('job');
    expect(rows[1].classList).not.toContain('job');
    expect(rows[0].querySelector('.kind')!.textContent).toBe('Job');
    expect(rows[1].querySelector('.kind')!.textContent).toBe('Tool');
    expect(rows[0].querySelector('.hint')!.textContent).toBe('PDF tools');
  });
});

describe('job links and the tool pages', () => {
  const pressed = (el: HTMLElement) => Array.from(el.querySelectorAll('.segmented button, .modes button, [role=radio], [aria-pressed]')).filter((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-checked') === 'true').map((b) => b.textContent!.trim());

  it.each(Object.keys(TABS) as TabTool[])('%s: every tab opens from its address and is called what the search thinks', async (tool) => {
    await setup('en', true);
    const f = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    for (const tab of tabList(tool)) {
      await router.navigateByUrl(`/${tool}?do=${tab.id}`);
      await vi.waitFor(() => expect(router.url).toBe(`/${tool}`));
      await f.whenStable();
      expect(pressed((f.nativeElement as HTMLElement).querySelector('main')!), tab.id).toContain(tab.label);
    }
  });

  it('keep what was typed out of the address, history, storage and stats', async () => {
    await setup('en', true);
    const f = TestBed.createComponent(App);
    const el = f.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/');
    await f.whenStable();
    const push = vi.spyOn(TestBed.inject(Location), 'go');
    const replace = vi.spyOn(TestBed.inject(Location), 'replaceState');
    type(el, 'input.search', 'shrink photo secretword');
    await f.whenStable();
    el.querySelector<HTMLAnchorElement>('app-job-links a')!.click();
    await vi.waitFor(() => expect(router.url).toBe('/photo'));
    await f.whenStable();
    // TestBed has a history of its own, so the calls to it are read, not the browser's.
    expect(push).toHaveBeenCalled();
    const seen = JSON.stringify([push.mock.calls, replace.mock.calls, location.href, history.state, { ...localStorage }, { ...sessionStorage }, record.mock.calls]);
    expect(seen).not.toMatch(/secretword|shrink/);
    push.mockRestore();
    replace.mockRestore();
  });
});
