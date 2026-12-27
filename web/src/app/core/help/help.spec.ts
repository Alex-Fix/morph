import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { HelpButton } from './help';
import { HELP } from './help-data';
import { TOOLS } from '../tools/tool-registry';
import { dict as pl } from '../i18n/lang/pl';

describe('tool help', () => {
  it('covers every ready tool with three steps', () => {
    for (const t of TOOLS.filter((x) => x.ready)) {
      expect(HELP[t.id], t.id).toBeDefined();
      expect(HELP[t.id].steps).toHaveLength(3);
    }
    for (const id of Object.keys(HELP)) expect(TOOLS.some((t) => t.id === id), id).toBe(true);
  });

  it('has a translation for every step', () => {
    for (const [id, h] of Object.entries(HELP)) for (const s of h.steps) expect(pl[s], `${id}: ${s}`).toBeTruthy();
  });

  it('keeps examples small enough to hand over', () => {
    for (const h of Object.values(HELP)) if (h.sample) expect(h.sample.text.length).toBeLessThan(1000);
  });
});

describe('Help button before its panel has loaded', () => {
  const setup = async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: 'json', children: [] }])] });
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
    await TestBed.inject(Router).navigateByUrl('/json');
    const f = TestBed.createComponent(HelpButton);
    const el = f.nativeElement as HTMLElement;
    document.body.append(el);
    f.detectChanges();
    const button = el.querySelector<HTMLButtonElement>('button.open')!;
    button.focus();
    button.click();
    return { f, el };
  };
  const dialog = (el: HTMLElement) => el.querySelector<HTMLDialogElement>('app-help-panel dialog')!;

  it('opens it when it is there', async () => {
    const { f, el } = await setup();
    await vi.waitFor(() => expect(dialog(el)?.open).toBe(true));
    f.destroy();
  });

  it.each([
    ['types', () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))],
    ['points', () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))],
    ['moves the focus', () => (document.activeElement as HTMLElement).blur()],
  ])('does not when the person %s meanwhile', async (_, act) => {
    const { f, el } = await setup();
    act();
    await f.whenStable();
    await new Promise((r) => setTimeout(r));
    expect(dialog(el).open).toBe(false);
    f.destroy();
  });
});
