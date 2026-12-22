import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { I18n } from '../../core/i18n/i18n.service';
import { StatsService } from '../../core/stats/stats.service';
import { UtilsPage } from './utils-page';

async function render() {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: StatsService, useValue: { record: vi.fn(() => Promise.resolve()) } }],
  });
  const fixture = TestBed.createComponent(UtilsPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('UtilsPage swap units button', () => {
  it('has a translated accessible name and an icon hidden from assistive tech', async () => {
    const { el } = await render();
    const btn = el.querySelector<HTMLButtonElement>('.swap-pair button.swap')!;
    expect(btn.getAttribute('aria-label')).toBe(TestBed.inject(I18n).t('Swap units'));
    expect(btn.getAttribute('aria-label')).toBe('Swap units');
    expect(btn.textContent?.trim()).toBe('');
    const svg = btn.querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
  });

  it('swaps the from and to units when clicked', async () => {
    const { fixture, el } = await render();
    const [from, to] = Array.from(el.querySelectorAll<HTMLSelectElement>('.swap-pair select'));
    const before = [from.value, to.value];
    expect(before[0]).not.toBe(before[1]);
    el.querySelector<HTMLButtonElement>('.swap-pair button.swap')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect([from.value, to.value]).toEqual([before[1], before[0]]);
  });
});
