import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, ViewContainerRef, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../i18n/i18n.service';
import { lazyPart } from '../lazy/lazy-part';
import { Shortcuts } from '../shortcuts/shortcuts.service';
import type { Early } from './palette';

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
        @if (failed()) { <p class="problem" role="alert">{{ i18n.t('This could not be loaded. Check your connection and try again.') }}</p> }
        @else { <p role="status">{{ i18n.t('Opening…') }}</p> }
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
  private pasted: Early['pasted'] = null;
  private enter = false;
  /** Text of an input method is not cut off halfway. */
  protected composing = false;

  constructor() {
    // Before the tools, which listen on the document and the window, as in the real window.
    const win = this.doc.defaultView;
    const take = (e: Event) => this.onContent(e as ClipboardEvent | DragEvent);
    for (const name of ['paste', 'dragover', 'drop']) win?.addEventListener(name, take, true);
    inject(DestroyRef).onDestroy(() => { for (const name of ['paste', 'dragover', 'drop']) win?.removeEventListener(name, take, true); });
  }

  protected onGlobalKey(e: KeyboardEvent) {
    if (!this.keys.matches(e, 'quick-open')) return;
    e.preventDefault();
    if (e.repeat) return;
    if (this.palette.now) this.palette.now.toggle();
    else if (this.dlg().nativeElement.open) this.dlg().nativeElement.close();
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

  private load() {
    this.failed.set(false);
    void this.palette.get().then((p) => { if (p) this.show(); else this.failed.set(true); });
  }

  /** The real window takes over, in one step, so no key is lost between the two. */
  protected show() {
    const d = this.dlg().nativeElement;
    const box = this.box().nativeElement;
    if (!d.open || !this.palette.now || this.composing) return;
    const early: Early = { text: box.value, start: box.selectionStart ?? 0, end: box.selectionEnd ?? 0, pasted: this.pasted, enter: this.enter };
    this.onClose();
    d.close();
    this.palette.now.open(early);
  }

  protected onInput() {
    if (this.pasted) this.pasted.typed = true;
    this.enter = false;
  }

  protected onKey(e: KeyboardEvent) {
    if (e.isComposing || e.keyCode === 229 || e.key !== 'Enter') return;
    e.preventDefault();
    this.enter = true;
    if (this.failed()) this.load();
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
    // What it is (a search, a file, a secret) is known only in the real window, so the text is not shown here.
    if (text) box.setRangeText('', at, box.selectionEnd ?? at, 'end');
    this.pasted = { text, files: Array.from(dt.files), at, typed: false };
    this.enter = false;
  }

  protected onClose() {
    this.box().nativeElement.value = '';
    this.pasted = null;
    this.enter = false;
  }

  protected onBackdrop(e: MouseEvent) {
    if (e.target === this.dlg().nativeElement) this.dlg().nativeElement.close();
  }
}
