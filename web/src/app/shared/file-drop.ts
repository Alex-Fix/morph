import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, booleanAttribute, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FileCheck } from '../core/files/file-check';
import { I18n } from '../core/i18n/i18n.service';
import { scrollTo } from './result-view';

/** Browsers repeat `dragover` at least every 350 ms while a file is over the page. When it stops, the file has left or Esc was pressed. */
const DRAG_GONE_MS = 600;
let count = 0;

/**
 * The place to choose or drop a file: a large zone while nothing is open, one row with the name afterwards. It only collects files
 * and shows the state; the tool checks them (as candidates: the open file stays until the new one is fine) and gives back the texts, translated.
 *
 * A drop counts anywhere on the page. A file is never left to the browser, which would open it and take the person out of the tool.
 * Content marked `leading` goes before the name, other content after the button.
 *
 * `compact` is for a tool whose main input is a text box: only a button for the head of that box, with the message on a line of its
 * own below. The head has to be a wrapping flex row. The page highlights the box while `dragging()` is true (class `drop-over`).
 */
@Component({
  selector: 'app-file-drop',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.compact]': 'compact()',
    '(dragover)': 'onOwnDrag($event)',
    '(drop)': 'onOwnDrop($event)',
    '(document:dragover)': 'onPageDrag($event)',
    '(document:drop)': 'onPageDrop($event)',
    '(document:dragstart)': 'setFromPage(true)',
    '(document:dragend)': 'setFromPage(false)',
    '(document:pointerdown)': 'setFromPage(false)',
  },
  template: `
    <ng-template #choose>
      <label class="btn" [class.primary]="!compact() && !open()" [class.off]="disabled()">{{ open() ? again() || button() : button() }}
        <input #picker type="file" [attr.aria-describedby]="compact() ? null : textId" [accept]="accept()" [multiple]="multiple()" [disabled]="disabled()" (change)="onPick()" />
      </label>
    </ng-template>
    @if (compact()) { <ng-container [ngTemplateOutlet]="choose" /> } @else {
    <div class="zone" role="group" [class.slim]="slim()" [class.open]="open()" [class.over]="dragging()" [attr.aria-label]="heading()">
      <ng-content select="[leading]" />
      <div class="text" [id]="textId">
        @if (open()) {
          <p class="name">{{ name() }}</p>
          <p class="note num" [attr.aria-hidden]="checking() || null">@if (checking()) { {{ i18n.t('Opening…') }} } @else { {{ detail() }}@if (flag(); as f) { · <strong>{{ f }}</strong> } }</p>
        } @else {
          <p class="big">{{ heading() }}</p>
        }
      </div>
      <div class="acts">
        <ng-container [ngTemplateOutlet]="choose" />
        <ng-content />
      </div>
      @if (!open()) { <p class="note" [attr.aria-hidden]="checking() || null">{{ checking() ? i18n.t('Opening…') : hint() }}</p> }
    </div>
    }
    <!-- Both status lines are always in the page, so a screen reader watches them before they say anything. -->
    <p class="sr-only" role="status">{{ checking() ? i18n.t('Opening…') : said() }}</p>
    @if (error(); as e) { <p class="err" role="alert">{{ e }}</p> }
    <p #extra class="extra" role="status">{{ leftOut() ? i18n.t('Only one file can be open here. The others were left out.') : '' }}</p>
  `,
  styleUrl: './file-drop.scss',
})
export class FileDrop {
  /** Only the button and the messages, without the zone. */
  readonly compact = input(false, { transform: booleanAttribute });
  /** A low zone in one row, for a page that has more to show. On a phone only the button and the hint. */
  readonly slim = input(false, { transform: booleanAttribute });
  /** What to do, while nothing is open. Also the name of the zone, so only `compact` goes without. */
  readonly heading = input('');
  /** The button while nothing is open, for example "Choose an image". */
  readonly button = input.required<string>();
  /** The button once something is open: "Choose another image", or "Add more images" for a list. Without it the button keeps its text. */
  readonly again = input('');
  readonly hint = input('');
  readonly accept = input('');
  readonly multiple = input(false);
  /** The open file, or for a list how many there are. Null while nothing is open. */
  readonly name = input<string | null>(null);
  /** Next to the name: size, format. */
  readonly detail = input('');
  /** After the detail, in bold: something to know before another file is chosen, such as "unsaved changes". */
  readonly flag = input('');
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
  private readonly picker = viewChild<ElementRef<HTMLInputElement>>('picker');
  protected readonly open = computed(() => this.name() !== null);
  /** True while a file that can be dropped is over the page. */
  readonly dragging = signal(false);
  /** Read with the button: which file is open, or what the zone is for. */
  protected readonly textId = `file-drop-${++count}`;
  private readonly extra = viewChild.required<ElementRef<HTMLElement>>('extra');
  /** What a screen reader hears once a file has opened. */
  protected readonly said = signal('');
  private lastName: string | null = null;
  private first = true;
  private runningRound: number | null = null;
  protected readonly checking = computed(() => this.check()?.running() ?? false);
  /** The round of the check whose load left files out. The message goes when a paste, Remove or another tab starts a new round. */
  private readonly leftOutIn = signal<number | null>(null);
  protected readonly leftOut = computed(() => !this.multiple() && this.leftOutIn() !== null && this.leftOutIn() === (this.check()?.round() ?? 0));
  /** Something on this page is being dragged, such as a preview. Browsers call that a file too, but it is not a new one. */
  private fromPage = false;
  /** Returns nothing on purpose: Angular cancels an event whose listener gives false, and a cancelled press starts no drag. */
  protected setFromPage(yes: boolean): void {
    this.fromPage = yes;
  }
  private gone: ReturnType<typeof setTimeout> | undefined;
  /** The button had the focus when the tool got busy, and a disabled button loses it. */
  private hadFocus = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.gone));
    effect(() => {
      const [running, round, name, error] = [this.checking(), this.check()?.round() ?? 0, this.name(), this.error()];
      untracked(() => this.sayOpened(running, round, name, error));
    });
    const injector = inject(Injector);
    effect(() => {
      const disabled = this.disabled();
      if (!disabled && !this.hadFocus) return;
      const el = this.picker()?.nativeElement;
      if (!el) return;
      this.hadFocus = disabled && el.ownerDocument.activeElement === el;
      if (disabled) return;
      afterNextRender(() => {
        const now = el.ownerDocument.activeElement;
        if (!now || now === el.ownerDocument.body) el.focus({ preventScroll: true });
      }, { injector });
    });
    effect(() => {
      if (this.leftOut() && !this.checking()) afterNextRender(() => scrollTo(this.extra().nativeElement, 'nearest'), { injector });
    });
  }

  /** A new name means that a file opened, and so does a check that ended well, for a file with the same name. A cancelled one has a new round. */
  private sayOpened(running: boolean, round: number, name: string | null, error: string | null) {
    // A compact button that comes back with its tab: the file on it is not new.
    if (this.first && this.compact()) this.lastName = name;
    this.first = false;
    if (running) {
      this.runningRound = round;
      this.said.set('');
      return;
    }
    const opened = name !== this.lastName || (this.runningRound === round && !error);
    this.runningRound = null;
    this.lastName = name;
    if (name === null) this.said.set('');
    else if (opened) this.said.set(this.multiple() ? name : this.i18n.t('“{name}” opened.', { name }));
  }

  focus(): void {
    this.picker()?.nativeElement.focus();
  }

  protected onPick() {
    const el = this.picker()!.nativeElement;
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
    // Behind a pane in full screen a compact button could not show why it refused a file.
    if (this.compact() && this.host.closest('[inert]')) return false;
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
