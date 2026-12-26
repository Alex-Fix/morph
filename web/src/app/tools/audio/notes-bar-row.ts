import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';

/** After this long without a scroll, someone who has the playing bar in view again is taken to follow it. */
const REST_MS = 3000;

/** One button for each bar, in a row that scrolls. The row is one stop for the Tab key; the arrow keys go from bar to bar. */
@Component({
  selector: 'app-notes-bar-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #row class="bars" role="toolbar" [attr.aria-label]="i18n.t('Bars')" (keydown)="onKey($event)" (scroll)="onScroll()">
      @for (n of numbers(); track n) {
        <button type="button" class="num" [attr.tabindex]="n - 1 === stop() ? 0 : -1" [attr.aria-label]="i18n.t('Play from bar {n}', { n })" [attr.aria-current]="n - 1 === current() ? 'true' : null"
          (focus)="focused.set(n - 1)" (click)="choose(n - 1)">{{ n }}</button>
      }
    </div>`,
  styles: `
    :host { display: block; min-width: 0; }
    .bars { display: flex; gap: 6px; padding: 4px; margin: -4px; overflow-x: auto; }
    button { flex: none; min-width: 44px; height: 44px; padding: 0 8px; border: 1px solid var(--control-border); border-radius: 10px; background: var(--surface); color: var(--text); font: 14px var(--font); cursor: pointer; }
    button:focus-visible { outline: 3px solid var(--focus); outline-offset: 1px; }
    button[aria-current] { background: var(--link); border-color: var(--link); color: var(--on-link); font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
    @media (forced-colors: active) { button[aria-current] { forced-color-adjust: none; background: Highlight; color: HighlightText; } }`,
})
export class NotesBarRow {
  protected readonly i18n = inject(I18n);
  readonly count = input.required<number>();
  /** The bar that is played, from 0; null when nothing plays. */
  readonly current = input<number | null>(null);
  /** The bar to start from, from 0. */
  readonly chosen = output<number>();

  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');
  protected readonly numbers = computed(() => Array.from({ length: this.count() }, (_, i) => i + 1));
  protected readonly focused = signal(0);
  protected readonly stop = computed(() => Math.min(this.focused(), this.count() - 1));

  private before: number | null = null;
  private browsing = false;
  private browsed = 0;
  /** Where the row was scrolled to from here; -1 after a scroll of the person. */
  private ownScroll = -1;

  constructor() {
    // Keeps the bar that plays in view, without moving the page, and not while the person looks for another bar.
    effect(() => {
      const i = this.current();
      const before = this.before;
      this.before = i;
      const row = this.row().nativeElement;
      const button = i === null ? undefined : row.children[i];
      if (!button) return;
      if (before === null || (performance.now() - this.browsed > REST_MS && (this.inView(button) || this.inView(row.children[before])))) this.browsing = false;
      if (this.browsing || this.inView(button)) return;
      row.scrollLeft += button.getBoundingClientRect().left - row.getBoundingClientRect().left - 8;
      this.ownScroll = row.scrollLeft;
    });
  }

  private inView(button?: Element): boolean {
    if (!button) return false;
    const box = this.row().nativeElement.getBoundingClientRect();
    const own = button.getBoundingClientRect();
    return own.left >= box.left && own.right <= box.right;
  }

  private browse() { this.browsing = true; this.browsed = performance.now(); }

  /** Every scroll that did not come from here is the person's: a finger, a wheel, the scroll bar or the focus. */
  protected onScroll() {
    if (Math.abs(this.row().nativeElement.scrollLeft - this.ownScroll) > 1) { this.ownScroll = -1; this.browse(); }
  }

  protected choose(i: number) {
    this.browsing = false;
    this.chosen.emit(i);
  }

  protected onKey(ev: KeyboardEvent) {
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const last = this.count() - 1;
    const to = { ArrowRight: this.stop() + 1, ArrowLeft: this.stop() - 1, Home: 0, End: last, PageDown: this.stop() + 8, PageUp: this.stop() - 8 }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    this.browse();
    (this.row().nativeElement.children[Math.max(0, Math.min(last, to))] as HTMLElement).focus();
  }
}
