import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, ViewContainerRef, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../i18n/i18n.service';
import { lazyPart } from '../lazy/lazy-part';
import { Shortcuts } from '../shortcuts/shortcuts.service';
import type { Early } from './palette';

/** Android keyboards compose Latin words too, so the end of a composition is not waited for longer than this. */
const COMPOSE_MS = 1000;
/** What moves through the rows or opens one in the real window. */
const KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter']);

/**
 * Opens quick open with Ctrl+K (or ⌘K). Its window (`Palette`) is not part of the first download: it is loaded when the page has settled.
 * Until then a box with the same look stands in. What is typed, pasted or dropped there, and Enter, go over to the real window. It is kept
 * in memory only, and closing the box forgets it.
 */
@Component({
  selector: 'app-quick-open',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './quick-open.scss',
  template: `
    <dialog #dlg [attr.aria-label]="i18n.t('Quick open')" (close)="onClose()" (click)="onBackdrop($event)">
      <div class="box">
        <input #box type="text" [attr.aria-label]="i18n.t('Search tools, pages and actions')" [placeholder]="i18n.t('Search tools, pages and actions')"
          autocomplete="off" autocapitalize="off" spellcheck="false" (input)="onInput()" (compositionstart)="composing = true" (compositionend)="composing = false; show()" (keydown)="onKey($event)" />
        @if (failed()) { <p class="problem" role="alert">{{ i18n.t('This could not be loaded. Check your connection and try again.') }}</p><button type="button" (click)="box.focus(); load()">{{ i18n.t('Try again') }}</button> }
        @else { <p role="status">@if (given()) { {{ i18n.t('Pasted text') }} · }{{ i18n.t('Opening…') }}</p> }
      </div>
    </dialog>
    <ng-container #slot />
  `,
  host: { '(document:keydown)': 'onGlobalKey($event)' },
})
export class QuickOpen {
  protected readonly i18n = inject(I18n);
  private readonly keys = inject(Shortcuts);
  private readonly doc = inject(DOCUMENT);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  private readonly slot = viewChild.required('slot', { read: ViewContainerRef });
  private readonly palette = lazyPart(() => import('./palette').then((m) => m.Palette), this.slot);
  protected readonly failed = signal(false);
  /** Text was pasted. It is not shown, only that it is there. */
  protected readonly given = signal(false);
  private pasted: Early['pasted'] = null;
  private keysPressed: string[] = [];
  private late: ReturnType<typeof setTimeout> | undefined;
  /** Text of an input method is not cut off halfway, if it ends soon. */
  protected composing = false;

  constructor() {
    // Before the tools, which listen on the document and the window, as in the real window.
    const win = this.doc.defaultView;
    const take = (e: Event) => this.onContent(e as ClipboardEvent | DragEvent);
    for (const name of ['paste', 'dragover', 'drop']) win?.addEventListener(name, take, true);
    inject(DestroyRef).onDestroy(() => { clearTimeout(this.late); for (const name of ['paste', 'dragover', 'drop']) win?.removeEventListener(name, take, true); });
  }

  protected onGlobalKey(e: KeyboardEvent) {
    if (!this.keys.matches(e, 'quick-open')) return;
    e.preventDefault();
    if (e.repeat) return;
    // Open with its window loaded: it only waits for an input method, so the text goes over now.
    if (this.dlg().nativeElement.open) { if (this.palette.now) this.show(true); else this.dlg().nativeElement.close(); }
    else if (this.palette.now) this.palette.now.toggle();
    else this.open();
  }

  open() {
    if (this.palette.now) { this.palette.now.open(); return; }
    const d = this.dlg().nativeElement;
    if (d.open) return;
    d.showModal();
    this.box().nativeElement.focus();
    this.load();
  }

  protected load() {
    this.failed.set(false);
    void this.palette.get().then((p) => { if (p) this.show(); else this.failed.set(true); });
  }

  /** The real window takes over, in one step, so no key is lost between the two. */
  protected show(now = false) {
    const d = this.dlg().nativeElement;
    const box = this.box().nativeElement;
    if (!d.open || !this.palette.now) return;
    if (this.composing && !now) { this.late ??= setTimeout(() => this.show(true), COMPOSE_MS); return; }
    const early: Early = { text: box.value, start: box.selectionStart ?? 0, end: box.selectionEnd ?? 0, pasted: this.pasted, keys: this.keysPressed };
    this.onClose();
    d.close();
    this.palette.now.open(early);
  }

  protected onInput() {
    if (this.pasted) this.pasted.typed = true;
    this.keysPressed = [];
    this.given.set(false);
  }

  protected onKey(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229 || !KEYS.has(e.key)) return;
    e.preventDefault();
    this.keysPressed.push(e.key);
    if (this.failed() && e.key === 'Enter') this.load();
  }

  private onContent(e: ClipboardEvent | DragEvent) {
    if (!this.dlg().nativeElement.open) return;
    const paste = e.type === 'paste';
    const dt = paste ? (e as ClipboardEvent).clipboardData : (e as DragEvent).dataTransfer;
    if (!dt || (!paste && !Array.from(dt.types).includes('Files'))) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragover') { dt.dropEffect = 'copy'; return; }
    const box = this.box().nativeElement;
    const at = box.selectionStart ?? box.value.length;
    const text = paste ? dt.getData('text/plain') : '';
    if (!text.trim() && !dt.files.length) return;
    // What it is (a search, a file, a secret) is known only in the real window, so the text is not shown here.
    if (text) box.setRangeText('', at, box.selectionEnd ?? at, 'end');
    this.pasted = { text, files: Array.from(dt.files), at, typed: false };
    this.given.set(!!text);
    this.keysPressed = [];
  }

  protected onClose() {
    this.box().nativeElement.value = '';
    this.pasted = null;
    this.given.set(false);
    this.composing = false;
    clearTimeout(this.late);
    this.late = undefined;
    this.keysPressed = [];
  }

  protected onBackdrop(e: MouseEvent) {
    if (e.target === this.dlg().nativeElement) this.dlg().nativeElement.close();
  }
}
