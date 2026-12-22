import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, ElementRef, computed, effect, inject, input, model, output, viewChild } from '@angular/core';
import { I18n } from '../i18n/i18n.service';
import { isMac } from '../palette/palette';
import { CodeEditorHost } from './code-editor-host';
import { editorHint, isRunKey } from './code-keys';
import type { CodeLanguage } from './code-languages';
import { EditorPrefs } from './editor-prefs.service';

export type CodeEditorMode = 'loading' | 'editor' | 'plain' | 'failed';

/** What the wrapper needs from the lazily loaded host, without importing it outside the `@defer` block. */
interface HostApi {
  focus(): void;
  openFind(): void;
  failed(): boolean;
}

let seq = 0;

/**
 * A code editor with syntax highlighting (CodeMirror 6), loaded lazily. Until it arrives, when it fails to load, or when
 * the visitor prefers it, a plain textarea with the same look is shown; typing is never lost. It has no CodeMirror import:
 * `@defer` puts the host and CodeMirror in their own chunk. It never stores code; only the content-free wrap and plain
 * choice is kept (see EditorPrefs).
 */
@Component({
  selector: 'app-code-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, CodeEditorHost],
  templateUrl: './code-editor.html',
  styleUrl: './code-editor.scss',
  host: { '[style.--code-min-lines]': 'minLines()' },
})
export class CodeEditor {
  protected readonly i18n = inject(I18n);
  protected readonly prefs = inject(EditorPrefs);
  private readonly cdr = inject(ChangeDetectorRef);
  private destroyed = false;
  private readonly mac = isMac();
  private readonly touch = typeof matchMedia === 'function' && matchMedia('(hover: none) and (pointer: coarse)').matches;

  /** Two-way `[(value)]`. Outside changes replace the document (into the undo history) only when they differ. */
  readonly value = model.required<string>();
  readonly language = input.required<CodeLanguage>();
  /** Accessible name, already translated. Set as aria-label: a `<label>` cannot name a contenteditable. */
  readonly label = input.required<string>();
  /** Extra ids (page hints, size alerts), joined with the editor's own hint id. */
  readonly describedBy = input<string | null>(null);
  readonly readonly = input(false);
  readonly lineNumbers = input(true);
  readonly minLines = input(8);
  /** Ctrl/Cmd+Enter emits `run`, in the editor and in the textarea. */
  readonly runShortcut = input(false);
  readonly run = output<void>();
  readonly mode = output<CodeEditorMode>();

  protected readonly hintId = `code-hint-${++seq}`;
  protected readonly describedIds = computed(() => [this.describedBy(), this.hint() ? this.hintId : null].filter((x) => !!x).join(' '));

  private readonly host = viewChild<HostApi>('host');
  private readonly failedNote = viewChild<ElementRef<HTMLElement>>('failedNote');
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');

  protected readonly state = computed<CodeEditorMode>(() => {
    if (this.prefs.plain()) return 'plain';
    if (this.failedNote()) return 'failed';
    const h = this.host();
    if (h) return h.failed() ? 'failed' : 'editor';
    return 'loading';
  });

  protected readonly hint = computed(() =>
    editorHint(this.i18n, { mac: this.mac, run: this.runShortcut(), plain: this.state() !== 'editor', readonly: this.readonly(), touch: this.touch }),
  );

  /** The textarea's focus and selection, handed to the editor (or the next textarea) when it replaces this one. */
  protected areaFocused = false;
  protected areaSel: { start: number; end: number } | null = null;
  private lastBox: HTMLTextAreaElement | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    effect(() => this.mode.emit(this.state()));
    // A new textarea (placeholder -> failed note) takes over focus and the caret when the old one had them.
    effect(() => {
      const el = this.box()?.nativeElement ?? null;
      if (el) this.handOver(el);
    });
  }

  /** Moves focus and the selection from the old textarea to `el` (a new textarea) once. */
  private handOver(el: HTMLTextAreaElement): void {
    const prev = this.lastBox;
    this.lastBox = el;
    if (!prev || el === prev || !this.areaFocused) return;
    // The value first, so the binding applying it later does not move the caret to the end.
    if (el.value !== this.value()) el.value = this.value();
    const sel = this.areaSel; // read before focus: the new box's focus handler records its own (end) caret
    el.focus();
    if (sel) {
      el.setSelectionRange(sel.start, sel.end);
      this.areaSel = sel;
    }
  }

  /** Focuses the editor, or the textarea in plain, loading or failed mode. */
  focus(): void {
    if (this.state() === 'editor') this.host()?.focus();
    else this.box()?.nativeElement.focus();
  }

  /** Find is shown (but aria-disabled) while the editor loads, so the toolbar does not shift when it arrives. */
  protected openFind(): void {
    if (this.state() !== 'editor') return;
    this.host()?.openFind();
  }

  protected toggleWrap(): void {
    this.prefs.setWrap(!this.prefs.wrap());
  }

  protected togglePlain(): void {
    this.areaFocused = false;
    this.prefs.setPlain(!this.prefs.plain());
  }

  protected onAreaInput(ev: Event): void {
    const el = ev.target as HTMLTextAreaElement;
    this.value.set(el.value);
    this.trackArea(el);
  }

  protected onAreaKey(ev: KeyboardEvent): void {
    if (this.runShortcut() && isRunKey(ev)) {
      ev.preventDefault();
      this.run.emit();
    }
  }

  protected trackArea(el: HTMLTextAreaElement): void {
    this.areaSel = { start: el.selectionStart, end: el.selectionEnd };
  }

  protected onAreaFocus(el: HTMLTextAreaElement, on: boolean): void {
    if (on) {
      this.areaFocused = true;
      this.trackArea(el);
      return;
    }
    // Chrome fires blur on a focused textarea while Angular removes it (still connected), when the editor or the
    // fallback textarea takes its place. Only a blur that leaves the element in the page means focus really moved.
    queueMicrotask(() => {
      if (this.destroyed) return; // the whole editor went away (page left): nothing to hand over
      if (el.isConnected) {
        if (el.ownerDocument.activeElement !== el) this.areaFocused = false;
        return;
      }
      if (!this.areaFocused) return;
      // Removed while focused: finish the swap now, before the next key event, instead of at the next scheduled
      // change detection (a frame later), so no keystroke lands on the page body in between.
      this.cdr.detectChanges();
      const box = this.box()?.nativeElement;
      if (box) this.handOver(box);
      else if (this.state() === 'editor') this.host()?.focus();
    });
  }
}
