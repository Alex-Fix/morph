import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { Handoff } from '../../core/handoff/handoff';
import { StatsService } from '../../core/stats/stats.service';
import { ANNOUNCE_DELAY_MS, ARRIVED_MAX, QrPage } from './qr-page';

function render(handed?: string) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: StatsService, useValue: { record: vi.fn(() => Promise.resolve()) } }],
  });
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  if (handed !== undefined) TestBed.inject(Handoff).send(handed, { tool: 'qr', label: 'Make a QR code' });
  const fixture = TestBed.createComponent(QrPage);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, status: el.querySelector<HTMLElement>('[role="status"].sr-only')! };
}

const later = () => new Promise((r) => setTimeout(r, ANNOUNCE_DELAY_MS + 80));

describe('QrPage with a handed-over address', () => {
  it('shows the address as text, makes the code, and announces it only after the first render', async () => {
    const url = 'https://shop.example.com/cart?token=abc#frag';
    const { fixture, el, status } = render(url);
    // The region is in the page, empty, at first render: a screen reader announces a region that is filled afterwards.
    expect(status.textContent?.trim()).toBe('');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(status.textContent?.trim()).toBe('');
    await later();
    fixture.detectChanges();
    expect(el.querySelector('textarea')!.value).toBe(url);
    expect(el.querySelector('img')).not.toBeNull();
    expect(status.textContent).toContain(`QR code made for: ${url}`);
  });

  it('keeps the live region in the page, empty, when nothing was handed over', async () => {
    const { fixture, status } = render();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(status.textContent?.trim()).toBe('');
  });

  it('clears the announcement on the first edit', async () => {
    const { fixture, el, status } = render('https://example.com/');
    await later();
    fixture.detectChanges();
    expect(status.textContent).toContain('QR code made for');
    const box = el.querySelector('textarea')!;
    box.value = 'hello';
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(status.textContent?.trim()).toBe('');
  });

  it('does not announce a code when the address is too long for one', async () => {
    const url = 'https://example.com/?q=' + 'a'.repeat(5000);
    const { fixture, el, status } = render(url);
    await later();
    fixture.detectChanges();
    expect(status.textContent?.trim()).toBe('');
    expect(el.querySelector('textarea')!.value).toBe(url);
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('too long');
  });

  it('reads out only the start of a long address that still fits', async () => {
    const url = 'https://example.com/?q=' + 'a'.repeat(600);
    const { fixture, status } = render(url);
    await later();
    fixture.detectChanges();
    expect(status.textContent!.length).toBeLessThan(ARRIVED_MAX + 60);
  });

  it('says so when the address has a user name or password, and changes nothing', async () => {
    const url = 'https://me:secret@example.com/private';
    const { fixture, el } = render(url);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.note')?.textContent).toContain('This address contains a user name or password.');
    expect(el.querySelector('textarea')!.value).toBe(url);
  });

  it('shows no such notice for an ordinary address', async () => {
    const { fixture, el } = render('https://example.com/a@b');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.note')?.textContent?.trim()).toBe('');
  });
});
