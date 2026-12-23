import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, HostListener, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { I18n } from '../i18n/i18n.service';
import { ThemeService } from '../theme/theme.service';
import { TourService } from '../tour/tour.service';
import { Shortcuts } from '../shortcuts/shortcuts.service';
import { ToolPrefs } from '../tools/tool-prefs';
import { samePage } from '../search/search';
import { ToolSearch } from '../search/tool-search';
import { PaletteItem, search } from './palette-items';

/** Whether this looks like a Mac, to show the right shortcut name. */
export function shortcutLabel(platform: string): string {
  return /mac|iphone|ipad/i.test(platform) ? '⌘K' : 'Ctrl+K';
}

/** True on a Mac, where the shortcut keys are shown with ⌘. */
export function isMac(): boolean {
  return shortcutLabel(typeof navigator === 'undefined' ? '' : navigator.platform) === '⌘K';
}

/**
 * Quick open: Ctrl+K (or ⌘K) opens a search box over the whole app. Type to find a tool, page or action, arrows to choose, Enter to go.
 * It is a native modal dialog with the combobox pattern, so focus is trapped, Escape closes it and the page behind is inert.
 */
@Component({
  selector: 'app-palette',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './palette.scss',
  template: `
    <dialog #dlg [attr.aria-label]="i18n.t('Quick open')" (close)="onClose()" (click)="onBackdrop($event)">
      <div class="box">
        <input #box type="text" role="combobox" [attr.aria-label]="i18n.t('Search tools, pages and actions')" aria-autocomplete="list" aria-controls="pal-list"
          [attr.aria-expanded]="results().length > 0" [attr.aria-activedescendant]="results().length ? 'pal-' + active() : null"
          [placeholder]="i18n.t('Search tools, pages and actions')" autocomplete="off" autocapitalize="off" spellcheck="false"
          [ngModel]="query()" (ngModelChange)="query.set($event); active.set(0)" (keydown)="onKey($event)" />
        <ul id="pal-list" role="listbox" [attr.aria-label]="i18n.t('Results')">
          @for (r of results(); track r.id; let i = $index) {
            <li role="option" [id]="'pal-' + i" [attr.aria-selected]="i === active()" [class.on]="i === active()" [class.job]="r.kind === 'Job'" (pointermove)="hover($event, i)" (click)="choose(r)">
              <span class="kind">{{ i18n.t(r.kind) }}</span><span class="text"><span class="label">{{ r.label }}</span> <span class="hint">{{ r.hint }}</span></span>
            </li>
          }
        </ul>
        @if (!results().length) { <p class="none">{{ i18n.t('Nothing matches "{q}".', { q: query() }) }}</p> }
        <p class="keys" aria-hidden="true">{{ i18n.t('↑ ↓ to move · Enter to open · Esc to close') }}</p>
        <p class="sr-only" role="status">@if (jobCount(); as j) { {{ j }}, }{{ results().length === 1 ? i18n.t('1 result') : i18n.t('{n} results', { n: results().length }) }}</p>
      </div>
    </dialog>
  `,
})
export class Palette {
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly prefs = inject(ToolPrefs);
  private readonly keys = inject(Shortcuts);
  private readonly theme = inject(ThemeService);
  private readonly tour = inject(TourService);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  protected readonly i18n = inject(I18n);
  protected readonly tools = inject(ToolSearch);
  private opener: HTMLElement | null = null;

  protected readonly query = signal('');
  protected readonly active = signal(0);
  protected readonly results = computed(() => search(this.tools.index(), this.query(), { recent: this.prefs.recent(), favorites: this.prefs.favorites() }));

  protected readonly jobCount = computed(() => this.tools.jobCount(this.results().filter((r) => r.kind === 'Job').length));

  constructor() {
    effect(() => {
      // Keep the highlighted row in view while moving with the arrow keys.
      const i = this.active();
      this.results();
      queueMicrotask(() => this.doc.getElementById('pal-' + i)?.scrollIntoView?.({ block: 'nearest' }));
    });
  }

  @HostListener('document:keydown', ['$event'])
  protected onGlobalKey(e: KeyboardEvent) {
    if (this.keys.matches(e, 'quick-open')) {
      e.preventDefault();
      if (!e.repeat) this.toggle();
    }
  }

  open() {
    const d = this.dlg().nativeElement;
    if (d.open) return;
    this.opener = this.doc.activeElement instanceof HTMLElement ? this.doc.activeElement : null;
    this.query.set('');
    this.active.set(0);
    d.showModal();
    this.box().nativeElement.value = ''; // the bound value is written a tick later; typing right away must not append to the old text
    this.box().nativeElement.focus();
  }

  toggle() {
    const d = this.dlg().nativeElement;
    if (d.open) d.close(); else this.open();
  }

  protected onClose() {
    // Give focus back to where it was, unless choosing an item already moved the user on.
    if (this.doc.activeElement === this.doc.body) {
      this.opener?.focus();
      // The opener may be hidden now (phone menu closed): fall back to the menu button, then the page.
      if (this.doc.activeElement === this.doc.body) (this.doc.querySelector<HTMLElement>('.topbar .menu:not([hidden])') ?? this.doc.getElementById('main'))?.focus();
    }
    this.opener = null;
  }

  protected onBackdrop(e: MouseEvent) {
    if (e.target === this.dlg().nativeElement) this.dlg().nativeElement.close();
  }

  protected onKey(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229) return; // Enter that confirms IME text must not pick a result
    const n = this.results().length;
    if (e.key === 'ArrowDown') { e.preventDefault(); if (n) this.active.set((this.active() + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (n) this.active.set((this.active() - 1 + n) % n); }
    else if (e.key === 'Home' && n) { e.preventDefault(); this.active.set(0); }
    else if (e.key === 'End' && n) { e.preventDefault(); this.active.set(n - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); const r = this.results()[this.active()]; if (r) this.choose(r); }
  }

  /** Only a real mouse move selects a row; the scrolling done by the arrow keys must not steal the selection. */
  protected hover(e: PointerEvent, i: number) {
    if (e.movementX !== 0 || e.movementY !== 0) this.active.set(i);
  }

  protected choose(it: PaletteItem) {
    this.opener = null;
    this.dlg().nativeElement.close();
    if (it.url) { void this.router.navigateByUrl(it.url, { replaceUrl: it.kind === 'Job' && samePage(it.url, this.router.url) }).then(() => this.doc.getElementById('main')?.focus()); return; }
    if (it.action === 'tour') void this.tour.start();
    else if (it.action?.startsWith('theme-')) this.theme.set(it.action.slice(6) as Parameters<ThemeService['set']>[0]);
  }
}
