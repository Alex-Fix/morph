import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { AudioPage } from './audio-page';
import { AudioToolService } from './audio-tool.service';

async function setup(missing: boolean) {
  const engineMissing = signal(missing);
  TestBed.configureTestingModule({ providers: [provideRouter([])] }).overrideComponent(AudioPage, { set: { providers: [{ provide: AudioToolService, useValue: { engineMissing } }] } });
  const f = TestBed.createComponent(AudioPage);
  const el = f.nativeElement as HTMLElement;
  await f.whenStable();
  return {
    engineMissing, el,
    stable: () => f.whenStable(),
    notices: () => [...el.querySelectorAll('[role=status].err')].filter((n) => n.textContent!.includes('conversion engine is not saved')).length,
    tab: async (i: number) => { el.querySelectorAll<HTMLButtonElement>('.segmented button')[i].click(); await f.whenStable(); },
    pick: async () => {
      const input = el.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', { value: [new File(['x'], 'a.wav', { type: 'audio/wav' })], configurable: true });
      input.dispatchEvent(new Event('change'));
      await f.whenStable();
    },
  };
}

describe('Audio page notice about the missing engine', () => {
  it('shows once on Convert, before and after a file is chosen, and never on Transcribe', async () => {
    const p = await setup(true);
    expect(p.notices()).toBe(1);
    expect(p.el.querySelector('.drop a[href="/offline"]')).not.toBeNull();
    await p.tab(1);
    expect(p.notices()).toBe(0);
    await p.tab(0);
    await p.pick();
    expect(p.el.querySelector('.drop')).toBeNull();
    expect(p.notices()).toBe(1);
    await p.tab(1);
    expect(p.notices()).toBe(0);
    await p.tab(0);
    p.engineMissing.set(false);
    await p.stable();
    expect(p.notices()).toBe(0);
  });
  it('does not show when the engine is there', async () => {
    const p = await setup(false);
    expect(p.notices()).toBe(0);
    await p.pick();
    expect(p.notices()).toBe(0);
  });
});
