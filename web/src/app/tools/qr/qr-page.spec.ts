import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { Handoff } from '../../core/handoff/handoff';
import { StatsService } from '../../core/stats/stats.service';
import { ARRIVED_MAX, QrPage } from './qr-page';

function render(handed?: string) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: StatsService, useValue: { record: vi.fn(() => Promise.resolve()) } }],
  });
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  if (handed !== undefined) TestBed.inject(Handoff).send(handed, { tool: 'qr', label: 'QR code' });
  const fixture = TestBed.createComponent(QrPage);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, status: el.querySelector<HTMLElement>('[role="status"].sr-only')! };
}

describe('QrPage with a handed-over address', () => {
  it('shows the address as text, makes the code and announces it politely', async () => {
    const url = 'https://shop.example.com/cart?token=abc#frag';
    const { fixture, el, status } = render(url);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('textarea')!.value).toBe(url);
    expect(el.querySelector('img')).not.toBeNull();
    expect(status.textContent).toContain(`QR code made for: ${url}`);
  });

  it('keeps the live region in the page, empty, when nothing was handed over, and says nothing while typing', async () => {
    const { fixture, el, status } = render();
    await fixture.whenStable();
    expect(status.textContent?.trim()).toBe('');
    const box = el.querySelector('textarea')!;
    box.value = 'hello';
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(status.textContent?.trim()).toBe('');
  });

  it('reads out only the start of a very long address, and the code still says it is too long', async () => {
    const url = 'https://example.com/?q=' + 'a'.repeat(5000);
    const { fixture, el, status } = render(url);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(status.textContent!.length).toBeLessThan(ARRIVED_MAX + 60);
    expect(el.querySelector('textarea')!.value).toBe(url);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('too long');
  });
});
