import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { MoreMenu } from './more-menu';

describe('MoreMenu', () => {
  function setup() {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(MoreMenu);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, el, button: () => el.querySelector<HTMLButtonElement>('button.more')! };
  }

  it('opens and closes from the button and lists the pages', () => {
    const { f, el, button } = setup();
    expect(el.querySelector('.panel')).toBeNull();
    button().click(); f.detectChanges();
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect([...el.querySelectorAll('.panel a')].length).toBe(5);
    button().click(); f.detectChanges();
    expect(el.querySelector('.panel')).toBeNull();
  });

  it('closes on Escape and returns focus to the button', () => {
    const { f, el, button } = setup();
    document.body.appendChild(el);
    button().click(); f.detectChanges();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    f.detectChanges();
    expect(el.querySelector('.panel')).toBeNull();
    expect(document.activeElement).toBe(button());
    el.remove();
  });

  it('closes on a click outside', () => {
    const { f, el, button } = setup();
    button().click(); f.detectChanges();
    document.body.click(); f.detectChanges();
    expect(el.querySelector('.panel')).toBeNull();
  });
});
