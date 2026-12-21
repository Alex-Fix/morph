import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatsService } from '../stats/stats.service';
import { ExtensionArrival } from './extension-arrival';
import { ExtensionBanner } from './extension-banner';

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
    expect(live?.textContent).toContain('Nothing was uploaded');
    expect(live?.textContent).toContain('5 characters');
    expect(el.textContent).toContain('From the page you were on. Nothing was uploaded');
    expect(el.textContent).toContain('Selection · 5 characters · example.com');
    expect(el.querySelector('.acts')).toBeNull(); // on the Open page the list is right there
  });

  it('dismiss forgets the content and moves focus to the main content', async () => {
    const { arrival, fixture, el } = await show();
    const main = document.createElement('main');
    main.id = 'main';
    main.tabIndex = -1;
    document.body.append(main, el);
    arrival.receive({ kind: 'text', text: 'hello' });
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
    expect(names).toContain('Encode & decode');
    await router.navigateByUrl('/uk/yaml');
    fixture.detectChanges();
    expect(arrival.held()).toBeNull();
  });
});
