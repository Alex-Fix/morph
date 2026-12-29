import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileHandoff } from '../files/file-handoff';
import { StatsService } from '../stats/stats.service';
import { ExtensionArrival } from './extension-arrival';
import { ExtensionBanner } from './extension-banner';
import { ExtensionBridge } from './extension-bridge';
import { ResultOffer } from './result-offer';

describe('ExtensionBanner', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }]), { provide: StatsService, useValue: { record: vi.fn(() => Promise.resolve()) } }] });
  });

  async function show() {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/open');
    const arrival = TestBed.inject(ExtensionArrival);
    const fixture = TestBed.createComponent(ExtensionBanner);
    return { router, arrival, fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('shows nothing until something arrived, then the chip with kind, size and host as plain text', async () => {
    const { arrival, fixture, el } = await show();
    fixture.detectChanges();
    expect(el.querySelector('.banner')).toBeNull();
    // The live region is in the page from the start, empty, and is filled when content arrives.
    const live = el.querySelector('[role=status]');
    expect(live).not.toBeNull();
    expect(live?.textContent?.trim()).toBe('');
    arrival.receive({ kind: 'text', text: 'hello', host: 'example.com' });
    fixture.detectChanges();
    expect(el.querySelector('[role=status]')).toBe(live);
    // On the Open page that page's own live region speaks, so this one stays empty there.
    expect(live?.textContent?.trim()).toBe('');
    expect(el.textContent).toContain('From the page you were on. Nothing was uploaded');
    expect(el.textContent).toContain('Selection · 5 characters · example.com');
    arrival.receive({ kind: 'text', text: 'hello', host: 'bank.example.' + 'a'.repeat(60) + '.evil.test' });
    fixture.detectChanges();
    expect(el.querySelector('small.meta')?.textContent).toMatch(/\.evil\.test$/);
    expect(el.querySelector('.acts')).toBeNull(); // on the Open page the list is right there
  });

  it('calls an address an address: no character count, and no page host for a link', async () => {
    const { arrival, fixture, el } = await show();
    arrival.receive({ kind: 'text', text: 'https://a.example/x', host: 'page.example', via: 'page' });
    fixture.detectChanges();
    expect(el.querySelector('small.meta')?.textContent).toBe('Page address · page.example');
    expect(el.textContent).not.toContain('characters');
    arrival.receive({ kind: 'text', text: 'https://a.example/x', host: 'page.example', via: 'link' });
    fixture.detectChanges();
    expect(el.querySelector('small.meta')?.textContent).toBe('Link address');
    expect(el.textContent).not.toContain('page.example');
  });

  it('says that what was typed or pasted in the extension came from there, not from the page', async () => {
    const { router, arrival, fixture, el } = await show();
    arrival.receive({ kind: 'text', text: 'hello', via: 'entered' });
    fixture.detectChanges();
    expect(el.querySelector('b.tx')?.textContent).toBe('From the extension. Nothing was uploaded');
    expect(el.querySelector('small.meta')?.textContent).toBe('Characters: 5');
    // An amount comes in fixed words that nobody typed.
    arrival.receive({ kind: 'text', text: 'length 10 km mi', via: 'entered' });
    arrival.open({ tool: 'utils', mode: 'units' }, true);
    await vi.waitFor(() => expect(router.url).toBe('/utils'));
    fixture.detectChanges();
    expect(el.querySelector('small.meta')?.textContent).toBe('');
    expect(el.querySelector('[role=status]')?.textContent).toContain('From the extension. Nothing was uploaded');
    arrival.receive({ kind: 'image', mime: 'image/png', bytes: new Uint8Array(4), name: 'image.png', via: 'entered' });
    fixture.detectChanges();
    expect(el.textContent).toContain('From the extension. Nothing was uploaded');
    expect(el.querySelector('small.meta')?.textContent).toContain('image.png');
  });

  it('dismiss forgets the content and moves focus to the main content', async () => {
    const { router, arrival, fixture, el } = await show();
    const main = document.createElement('main');
    main.id = 'main';
    main.tabIndex = -1;
    document.body.append(main, el);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    arrival.receive({ kind: 'text', text: 'hello' });
    arrival.open({ tool: 'json' }, true);
    await router.navigateByUrl('/json');
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('button.x')!.focus();
    el.querySelector<HTMLButtonElement>('button.x')!.click();
    fixture.detectChanges();
    expect(arrival.held()).toBeNull();
    expect(el.querySelector('.banner')).toBeNull();
    expect(document.activeElement).toBe(main);
    expect(el.querySelector('[role=status]')?.textContent?.trim()).toBe('');
    main.remove();
    el.remove();
  });

  it('dismiss on the Open page closes only the banner and moves focus to the title; opening a tool brings it back', async () => {
    const { router, arrival, fixture, el } = await show();
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const main = document.createElement('main');
    main.id = 'main';
    main.innerHTML = '<h1 tabindex="-1">Open with…</h1>';
    document.body.append(main, el);
    arrival.receive({ kind: 'text', text: 'hello' });
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('button.x')!.click();
    fixture.detectChanges();
    expect(el.querySelector('.banner')).toBeNull();
    expect(arrival.held()?.text).toBe('hello');
    expect(document.activeElement).toBe(main.querySelector('h1'));
    arrival.open({ tool: 'json' }, true);
    await router.navigateByUrl('/json');
    fixture.detectChanges();
    expect(el.querySelector('.banner')).not.toBeNull();
    await router.navigateByUrl('/');
    expect(arrival.held()).toBeNull();
    main.remove();
    el.remove();
  });

  it('offers another tool on a tool page, and forgets the content when the person goes elsewhere', async () => {
    const { arrival, router, fixture, el } = await show();
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    arrival.receive({ kind: 'text', text: '{"a":1}' });
    arrival.open({ tool: 'json' }, true);
    await router.navigateByUrl('/json');
    fixture.detectChanges();
    expect(el.querySelector('.acts button')?.textContent).toContain('Choose another tool');
    const names = Array.from(el.querySelectorAll('dialog .name')).map((n) => n.textContent);
    expect(names).not.toContain('JSON formatter');
    expect(names).toContain('Encode and decode text');
    await router.navigateByUrl('/uk/yaml');
    fixture.detectChanges();
    expect(arrival.held()).toBeNull();
  });

  it('announces the arrival on a tool page and puts focus on the first row of the dialog', async () => {
    const { arrival, router, fixture, el } = await show();
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    document.body.append(el);
    arrival.receive({ kind: 'text', text: '{"a":1}' });
    arrival.open({ tool: 'yaml' }, true);
    await router.navigateByUrl('/yaml');
    fixture.detectChanges();
    expect(el.querySelector('[role=status]')?.textContent).toContain('Nothing was uploaded');
    el.querySelector<HTMLButtonElement>('.acts button')!.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(el.querySelector('dialog button.row'));
    el.remove();
  });

  it('hands an image to another tab of the tool that is open, and keeps the banner', async () => {
    const { router, arrival, el } = await show();
    arrival.receive({ kind: 'image', bytes: new Uint8Array(3), mime: 'image/png', name: 'a.png' });
    arrival.open({ tool: 'photo' }, true);
    await vi.waitFor(() => expect(router.url).toBe('/photo'));
    expect(TestBed.inject(FileHandoff).take('photo')).toHaveLength(1);
    arrival.open({ tool: 'photo', mode: 'ocr' });
    await vi.waitFor(() => { expect(router.url).toBe('/photo'); expect(router.currentNavigation()).toBeNull(); });
    expect(arrival.held()).not.toBeNull();
    expect(TestBed.inject(FileHandoff).takeWithMode('photo')).toMatchObject({ mode: 'ocr', files: [{ name: 'a.png' }] });
    el.remove();
  });

  describe('Put result back', () => {
    const PB = 'P'.repeat(22);
    const EXT = 'abcdefghijklmnopabcdefghijklmnop';

    async function onTool(result: () => string, answer: unknown = { status: 'answered', parsed: { ok: true } }) {
      const putBack = vi.fn(() => Promise.resolve(answer));
      TestBed.overrideProvider(ExtensionBridge, { useValue: { putBack } });
      const ctx = await show();
      await ctx.router.navigateByUrl('/json');
      vi.spyOn(ctx.router, 'navigate').mockResolvedValue(true);
      ctx.arrival.receive({ kind: 'text', text: 'abc', putback: PB }, EXT);
      ctx.arrival.open({ tool: 'json' });
      TestBed.runInInjectionContext(() => TestBed.inject(ResultOffer).offer('json', result));
      ctx.fixture.detectChanges();
      return { ...ctx, putBack };
    }
    const button = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes('Put result back'));

    it('shows the button only when the text came from a field and the tool has a result', async () => {
      const { el, fixture } = await onTool(() => '{"a":1}');
      expect(button(el)).toBeDefined();
      expect(el.textContent).toContain('Replaces the text you selected in the page with the result.');
      fixture.destroy();
    });

    it('has no button when the tool offers an empty result or the text did not come from a field', async () => {
      const empty = await onTool(() => '');
      expect(button(empty.el)).toBeUndefined();
      empty.arrival.receive({ kind: 'text', text: 'abc' }, EXT);
      empty.arrival.open({ tool: 'json' });
      empty.fixture.detectChanges();
      expect(button(empty.el)).toBeUndefined();
    });

    it('sends the tool\'s current result on click, then says so and drops the button', async () => {
      const { el, fixture, putBack } = await onTool(() => 'NEW TEXT');
      button(el)!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(putBack).toHaveBeenCalledWith(EXT, PB, 'NEW TEXT');
      expect(el.textContent).toContain('Put back into the page.');
      expect(el.querySelector('[role=status]')?.textContent).toContain('Put back into the page.');
      expect(button(el)).toBeUndefined();
    });

    it('shows a clear alert when the field is gone, and keeps the content', async () => {
      const { el, fixture, arrival } = await onTool(() => 'x', { status: 'answered', parsed: { ok: false, error: 'gone' } });
      button(el)!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      const alert = el.querySelector('[role=alert]');
      expect(alert?.textContent).toContain('The field is no longer on the page');
      expect(arrival.held()).not.toBeNull();
    });

    it('while sending: aria-disabled (not disabled, so focus stays), a second click is ignored, and the status says so', async () => {
      let release: (v: unknown) => void = () => undefined;
      const slow = new Promise((r) => { release = r; });
      const putBack = vi.fn(() => slow);
      TestBed.overrideProvider(ExtensionBridge, { useValue: { putBack } });
      const ctx = await show();
      await ctx.router.navigateByUrl('/json');
      ctx.arrival.receive({ kind: 'text', text: 'abc', putback: PB }, EXT);
      ctx.arrival.open({ tool: 'json' });
      TestBed.runInInjectionContext(() => TestBed.inject(ResultOffer).offer('json', () => 'x'));
      ctx.fixture.detectChanges();
      const b = button(ctx.el)!;
      b.focus();
      b.click();
      b.click();
      ctx.fixture.detectChanges();
      expect(putBack).toHaveBeenCalledTimes(1);
      expect(b.getAttribute('aria-disabled')).toBe('true');
      expect(b.disabled).toBe(false);
      expect(ctx.el.textContent).toContain('Putting back…');
      release({ status: 'answered', parsed: { ok: true } });
      await ctx.fixture.whenStable();
    });

    it('wrong tab: the button stays and keeps focus', async () => {
      const { el, fixture } = await onTool(() => 'x', { status: 'answered', parsed: { ok: false, error: 'inactive' } });
      document.body.append(el);
      const b = button(el)!;
      b.focus();
      b.click();
      await fixture.whenStable();
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
      expect(el.querySelector('[role=alert]')?.textContent).toContain('Go back to the tab');
      expect(document.activeElement).toBe(button(el));
      el.remove();
    });
  });
});
