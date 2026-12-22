import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, model, output, viewChild } from '@angular/core';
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
  private readonly mac = isMac();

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
  protected readonly describedIds = computed(() => [this.describedBy(), this.hintId].filter((x) => !!x).join(' '));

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
    editorHint(this.i18n, { mac: this.mac, run: this.runShortcut(), plain: this.state() !== 'editor', readonly: this.readonly() }),
  );

  /** The textarea's focus and selection, handed to the editor (or the next textarea) when it replaces this one. */
  protected areaFocused = false;
  protected areaSel: { start: number; end: number } | null = null;
  private lastBox: HTMLTextAreaElement | null = null;

  constructor() {
    effect(() => this.mode.emit(this.state()));
    // A new textarea (placeholder -> failed note) takes over focus and the caret when the old one had them.
    effect(() => {
      const el = this.box()?.nativeElement ?? null;
      const prev = this.lastBox;
      this.lastBox = el;
      if (!el || !prev || el === prev || !this.areaFocused) return;
      el.focus();
      if (this.areaSel) el.setSelectionRange(this.areaSel.start, this.areaSel.end);
    });
  }

  /** Focuses the editor, or the textarea in plain, loading or failed mode. */
  focus(): void {
    if (this.state() === 'editor') this.host()?.focus();
    else this.box()?.nativeElement.focus();
  }

  protected openFind(): void {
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
    this.areaFocused = on;
    if (on) this.trackArea(el);
  }
}
