import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { FileCheck } from '../core/files/file-check';
import { I18n } from '../core/i18n/i18n.service';

/** Browsers repeat `dragover` at least every 350 ms while a file is over the page. When it stops, the file has left or Esc was pressed. */
const DRAG_GONE_MS = 600;

/**
 * The place to choose or drop a file: a large zone while nothing is open, one row with the name afterwards. It only collects files
 * and shows the state; the tool checks them (as candidates: the open file stays until the new one is fine) and gives back the texts, translated.
 *
 * A drop counts anywhere on the page. A file is never left to the browser, which would open it and take the person out of the tool.
 * Content marked `leading` goes before the name, other content after the button.
 */
@Component({
  selector: 'app-file-drop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(dragover)': 'onOwnDrag($event)',
    '(drop)': 'onOwnDrop($event)',
    '(document:dragover)': 'onPageDrag($event)',
    '(document:drop)': 'onPageDrop($event)',
    '(document:dragstart)': 'fromPage = true',
    '(document:dragend)': 'fromPage = false',
    '(document:pointerdown)': 'fromPage = false',
  },
  template: `
    <div class="zone" role="group" [class.open]="open()" [class.over]="dragging()" [attr.aria-label]="heading()">
      <ng-content select="[leading]" />
      <div class="text">
        @if (open()) {
          <p class="name">{{ name() }}</p>
          <p class="note num" [attr.aria-hidden]="checking() || null">{{ checking() ? i18n.t('Opening…') : detail() }}</p>
        } @else {
          <p class="big">{{ heading() }}</p>
        }
      </div>
      <label class="btn" [class.primary]="!open()" [class.off]="disabled()">{{ open() ? again() : button() }}
        <input #picker type="file" [accept]="accept()" [multiple]="multiple()" [disabled]="disabled()" (change)="onPick()" />
      </label>
      <ng-content />
      @if (!open()) { <p class="note" [attr.aria-hidden]="checking() || null">{{ checking() ? i18n.t('Opening…') : hint() }}</p> }
    </div>
    <!-- Always in the page, so a screen reader watches it before it says anything. -->
    <p class="sr-only" role="status">{{ checking() ? i18n.t('Opening…') : '' }}</p>
    @if (error(); as e) { <p class="err" role="alert">{{ e }}</p> }
    @if (leftOut()) { <p class="extra" role="status">{{ i18n.t('Only one file can be open here. The others were left out.') }}</p> }
  `,
  styleUrl: './file-drop.scss',
})
export class FileDrop {
  /** What to do, while nothing is open. Also the name of the zone. */
  readonly heading = input.required<string>();
  /** The button while nothing is open, for example "Choose an image". */
  readonly button = input.required<string>();
  /** The button once something is open: "Choose another image", or "Add more images" for a list. */
  readonly again = input.required<string>();
  readonly hint = input('');
  readonly accept = input('');
  readonly multiple = input(false);
  /** The open file, or for a list how many there are. Null while nothing is open. */
  readonly name = input<string | null>(null);
  /** Next to the name: size, format. */
  readonly detail = input('');
  /** The check that new files go through: shows "Opening…" while it runs. */
  readonly check = input<FileCheck | null>(null);
  /** The tool is busy: the button is off and a dropped file is ignored. */
  readonly disabled = input(false);
  /** Why the last file was not opened (see `rejectedFileText`). */
  readonly error = input<string | null>(null);
  /** For a page with more than one zone: takes only what is dropped on the zone itself. */
  readonly ownDropsOnly = input(false);
  readonly chosen = output<File[]>();

  protected readonly i18n = inject(I18n);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly picker = viewChild.required<ElementRef<HTMLInputElement>>('picker');
  protected readonly open = computed(() => this.name() !== null);
  protected readonly dragging = signal(false);
  protected readonly checking = computed(() => this.check()?.running() ?? false);
  /** The round of the check whose load left files out. The message goes when a paste, Remove or another tab starts a new round. */
  private readonly leftOutIn = signal<number | null>(null);
  protected readonly leftOut = computed(() => !this.multiple() && this.leftOutIn() !== null && this.leftOutIn() === (this.check()?.round() ?? 0));
  /** Something on this page is being dragged, such as a preview. Browsers call that a file too, but it is not a new one. */
  protected fromPage = false;
  private gone: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.gone));
  }

  focus(): void {
    this.picker().nativeElement.focus();
  }

  protected onPick() {
    const el = this.picker().nativeElement;
    const list = Array.from(el.files ?? []);
    el.value = ''; // so the same file can be chosen again
    this.take(list);
  }

  protected onOwnDrag(ev: DragEvent) {
    if (this.ownDropsOnly()) this.drag(ev);
  }

  protected onOwnDrop(ev: DragEvent) {
    if (this.ownDropsOnly()) this.drop(ev);
  }

  protected onPageDrag(ev: DragEvent) {
    if (this.ownDropsOnly()) {
      if (this.host.contains(ev.target as Node)) return;
      this.dragging.set(false);
      this.refuse(ev);
    } else this.drag(ev);
  }

  protected onPageDrop(ev: DragEvent) {
    if (this.ownDropsOnly()) this.refuse(ev);
    else this.drop(ev);
    this.fromPage = false;
    this.dragging.set(false);
  }

  private drag(ev: DragEvent) {
    if (!isForUs(ev)) return;
    if (!this.takes()) return this.refuse(ev);
    ev.preventDefault();
    ev.dataTransfer!.dropEffect = 'copy';
    this.dragging.set(true);
    clearTimeout(this.gone);
    this.gone = setTimeout(() => this.dragging.set(false), DRAG_GONE_MS);
  }

  private drop(ev: DragEvent) {
    if (!isForUs(ev)) return;
    if (!this.takes()) return this.refuse(ev);
    ev.preventDefault();
    this.take(Array.from(ev.dataTransfer!.files));
  }

  /** Shows that the file cannot go here, and keeps the browser from opening it. */
  private refuse(ev: DragEvent) {
    if (!isForUs(ev)) return;
    ev.preventDefault();
    ev.dataTransfer!.dropEffect = 'none';
  }

  private takes(): boolean {
    return !this.disabled() && !this.fromPage && !this.host.ownerDocument.querySelector('dialog[open]');
  }

  private take(list: File[]) {
    if (list.length === 0 || this.disabled()) return;
    this.chosen.emit(list);
    // The tool has started its check by now, so this is the round of these files.
    this.leftOutIn.set(!this.multiple() && list.length > 1 ? this.check()?.round() ?? 0 : null);
  }
}

/** A drag with files that nothing else on the page has handled. */
function isForUs(ev: DragEvent): boolean {
  return !ev.defaultPrevented && !!ev.dataTransfer && Array.from(ev.dataTransfer.types).includes('Files');
}
