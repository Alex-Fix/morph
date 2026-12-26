import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { NotesTransport } from './notes-transport';

async function setup(inputs: Record<string, unknown> = {}) {
  const f = TestBed.createComponent(NotesTransport);
  const set = async (values: Record<string, unknown>) => { for (const [k, v] of Object.entries(values)) f.componentRef.setInput(k, v); await f.whenStable(); };
  await set({ starts: [0, 5, 10, 15], length: 20.4, ...inputs });
  const el = f.nativeElement as HTMLElement;
  const said: unknown[] = [];
  const c = f.componentInstance;
  c.toggle.subscribe(() => said.push('toggle'));
  c.step.subscribe((d) => said.push(d));
  c.seek.subscribe((b) => said.push({ seek: b }));
  c.repeatToggle.subscribe(() => said.push('repeat'));
  c.repeatChange.subscribe((r) => said.push(r));
  return { f, el, set, said, slider: el.querySelector('input')!, named: (n: string) => [...el.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent)!.trim() === n)! };
}

describe('NotesTransport', () => {
  it('says where it is, in times of the recording', async () => {
    const p = await setup({ offset: 60, position: 11.2, current: 2 });
    expect(p.el.querySelector('.time')!.textContent).toBe('1:11 / 1:20');
    expect(p.el.querySelector('.bar')!.textContent).toBe('Bar 3 of 4');
    expect(p.slider.value).toBe('2');
    expect(p.slider.getAttribute('aria-valuetext')).toBe('Bar 3 of 4, 1:11');
  });
  it('plays, pauses and goes from bar to bar', async () => {
    const p = await setup();
    p.named('Play').click();
    p.named('Next bar').click();
    p.named('Previous bar').click();
    expect(p.said).toEqual(['toggle', 1, -1]);
    await p.set({ playing: true, position: 16, current: 3 });
    expect(p.named('Pause')).toBeTruthy();
    expect(p.named('Next bar').getAttribute('aria-disabled')).toBe('true');
    p.named('Next bar').click();
    expect(p.said).toHaveLength(3);
    await p.set({ repeat: { first: 2, last: 3 } }); // round to the first
    expect(p.named('Next bar').hasAttribute('aria-disabled')).toBe(false);
  });
  it('moves with the slider only when it is let go', async () => {
    const p = await setup({ position: 1, current: 0, playing: true });
    p.slider.value = '3';
    p.slider.dispatchEvent(new Event('input'));
    await p.set({ position: 6, current: 1 });
    expect(p.said).toEqual([]);
    expect(p.slider.value).toBe('3');
    expect(p.el.querySelector('.time')!.textContent).toBe('0:15 / 0:20');
    p.slider.dispatchEvent(new Event('change'));
    expect(p.said).toEqual([{ seek: 3 }]);
  });
  it('follows the music again when the slider is let go without a change', async () => {
    const p = await setup({ position: 1, current: 0, playing: true });
    for (const over of ['pointerup', 'pointercancel', 'blur']) {
      p.slider.value = '3';
      p.slider.dispatchEvent(new Event('input'));
      await p.f.whenStable();
      expect(p.el.querySelector('.bar')!.textContent).toBe('Bar 4 of 4');
      p.slider.dispatchEvent(new Event(over));
      await new Promise((r) => setTimeout(r));
      await p.f.whenStable();
      expect(p.el.querySelector('.bar')!.textContent, over).toBe('Bar 1 of 4');
      expect(p.slider.value).toBe('0');
    }
    expect(p.said).toEqual([]);
  });
  it('shows the first and last bar only while they are repeated', async () => {
    const p = await setup();
    expect(p.el.querySelector('select')).toBeNull();
    p.named('Repeat bars').click();
    await p.set({ repeat: { first: 1, last: 2 } });
    expect(p.named('Repeat bars').getAttribute('aria-pressed')).toBe('true');
    const [first, last] = p.el.querySelectorAll('select');
    expect([first.selectedIndex, last.selectedIndex]).toEqual([1, 2]);
    expect(first.closest('label')!.textContent).toContain('First bar');
    last.selectedIndex = 3;
    last.dispatchEvent(new Event('change'));
    expect(p.said).toEqual(['repeat', { end: 'last', bar: 3 }]);
    await p.set({ repeat: null, left: true });
    expect(p.el.querySelector('[role=status]')!.textContent).toContain('Repeating is off');
  });
});
