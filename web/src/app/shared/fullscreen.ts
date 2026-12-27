import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, inject, signal } from '@angular/core';
import { I18n } from '../core/i18n/i18n.service';

const OPEN_CLASS = 'morph-fs';
/** Page-wide overlays that must keep working while a pane is full screen (quick open with Ctrl+K, the tour, the welcome note). */
const KEEP = 'app-quick-open, app-tour, app-welcome';

/**
 * A button for the head of an input or output pane: it makes the pane (the nearest <section> around the button) fill the
 * screen, so long text is easier to read or edit. Esc or the button again goes back. While it is open everything else on the
 * page is inert (not reachable by keyboard or screen reader) and the page behind does not scroll. The styles are global
 * (`.morph-fs` in styles.scss). Nothing leaves the page.
 */
@Component({
  selector: 'app-fullscreen',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="fs" [attr.aria-label]="i18n.t(open() ? 'Exit full screen' : 'Full screen')" [attr.title]="i18n.t(open() ? 'Exit full screen (Esc)' : 'Full screen')" (click)="toggle()">
      @if (open()) {
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 1v5H1M10 15v-5h5M15 6h-5V1M1 10h5v5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      } @else {
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M1 6V1h5M15 10v5h-5M10 1h5v5M6 15H1v-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      }
    </button>
  `,
  styles: `
    :host { display: inline-flex; margin-right: auto; }
    .fs { display: inline-grid; place-items: center; width: var(--fs-size, 30px); height: var(--fs-size, 30px); padding: 0; border: 0; border-radius: 8px; background: transparent; color: var(--muted); cursor: pointer; }
    .fs:hover { background: var(--hover); color: var(--text); }
    .fs:focus-visible { outline: 3px solid var(--focus); outline-offset: 1px; }
    @media (hover: none) and (pointer: coarse) { .fs { width: 44px; height: 44px; } }
  `,
})
export class FullscreenToggle implements OnDestroy {
  protected readonly i18n = inject(I18n);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly doc = inject(DOCUMENT);
  protected readonly open = signal(false);
  private pane: HTMLElement | null = null;
  private opener: HTMLElement | null = null;
  private readonly made: HTMLElement[] = [];

  protected toggle(): void {
    if (this.open()) this.close(); else this.show();
  }

  private show(): void {
    const pane = this.host.nativeElement.closest('section');
    if (!pane) return;
    this.pane = pane;
    const active = this.doc.activeElement;
    // Safari and Firefox on a Mac do not focus a clicked button, so the focus is then on <body>: use the button instead.
    this.opener = active instanceof HTMLElement && active !== this.doc.body ? active : null;
    pane.classList.add(OPEN_CLASS);
    this.doc.body.classList.add('morph-fs-open');
    // Everything outside the pane becomes inert: siblings of the pane and of each of its ancestors.
    for (let n: HTMLElement | null = pane; n && n !== this.doc.body; n = n.parentElement) {
      for (const sib of Array.from(n.parentElement?.children ?? [])) {
        if (sib !== n && sib instanceof HTMLElement && !sib.hasAttribute('inert') && !sib.matches(KEEP)) { sib.setAttribute('inert', ''); this.made.push(sib); }
      }
    }
    this.open.set(true);
  }

  private close(restoreFocus = true): void {
    this.pane?.classList.remove(OPEN_CLASS);
    this.doc.body.classList.remove('morph-fs-open');
    for (const el of this.made) el.removeAttribute('inert');
    this.made.length = 0;
    this.pane = null;
    this.open.set(false);
    if (!restoreFocus) return;
    const back = this.host.nativeElement.querySelector('button');
    (this.opener?.isConnected ? this.opener : back)?.focus();
  }

  @HostListener('document:keydown.escape', ['$event'])
  protected onEscape(e: Event): void {
    // An open dialog (quick open) takes the Esc itself.
    if (!this.open() || this.doc.querySelector('dialog[open]')) return;
    this.close();
  }

  ngOnDestroy(): void {
    // The page was left (or the pane removed) while open: undo what was changed outside this component.
    if (this.open()) this.close(false);
  }
}
