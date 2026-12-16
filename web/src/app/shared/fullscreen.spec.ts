import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { FullscreenToggle } from './fullscreen';

@Component({
  imports: [FullscreenToggle],
  template: `<main><nav id="side"><a href="#">x</a></nav><div id="wrap"><section id="pane"><div class="pane-head"><span>Input</span><app-fullscreen /></div><textarea></textarea></section><section id="other"></section></div></main>`,
})
class Host {}

describe('FullscreenToggle', () => {
  const setup = () => {
    const f = TestBed.createComponent(Host);
    document.body.appendChild(f.nativeElement);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, el, btn: el.querySelector('app-fullscreen button') as HTMLButtonElement, pane: el.querySelector('#pane') as HTMLElement };
  };

  it('makes the pane fill the screen, makes the rest inert, and undoes it', () => {
    const { f, el, btn, pane } = setup();
    btn.click(); f.detectChanges();
    expect(pane.classList.contains('morph-fs')).toBe(true);
    expect(document.body.classList.contains('morph-fs-open')).toBe(true);
    expect(el.querySelector('#other')!.hasAttribute('inert')).toBe(true);
    expect(el.querySelector('#side')!.hasAttribute('inert')).toBe(true);
    expect(pane.hasAttribute('inert')).toBe(false);
    btn.click(); f.detectChanges();
    expect(pane.classList.contains('morph-fs')).toBe(false);
    expect(document.body.classList.contains('morph-fs-open')).toBe(false);
    expect(el.querySelector('#other')!.hasAttribute('inert')).toBe(false);
    el.remove();
  });

  it('closes on Esc and gives focus back to the button', () => {
    const { f, el, btn, pane } = setup();
    btn.focus(); btn.click(); f.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    f.detectChanges();
    expect(pane.classList.contains('morph-fs')).toBe(false);
    expect(document.activeElement).toBe(btn);
    el.remove();
  });

  it('leaves nothing behind when the page is left while open', () => {
    const { f, el, btn } = setup();
    btn.click(); f.detectChanges();
    f.destroy();
    expect(document.body.classList.contains('morph-fs-open')).toBe(false);
    el.remove();
  });
});
