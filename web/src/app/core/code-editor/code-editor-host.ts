import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, InjectionToken, Injector, OnInit, afterNextRender, ViewEncapsulation, effect, inject, input, output, signal } from '@angular/core';
import { defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory } from '@codemirror/commands';
import { bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { Annotation, Compartment, EditorSelection, EditorState, Extension, Prec } from '@codemirror/state';
import { EditorView, ViewUpdate, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { I18n } from '../i18n/i18n.service';
import { codeHighlighter } from './code-highlight';
import { CodeLanguage, indentWidth, loadLanguage } from './code-languages';
import { codePhrases } from './code-phrases';

/** Loads a language pack. A token so a spec can make it fail; the app always uses `loadLanguage`. */
export const CODE_LANGUAGE_LOADER = new InjectionToken<typeof loadLanguage>('CODE_LANGUAGE_LOADER', { factory: () => loadLanguage });

/** Marks a change that came from outside (the page set a new value), so it is not echoed back as an edit. */
const External = Annotation.define<boolean>();

/** Indent step and tab width for a language. */
function indentExt(lang: CodeLanguage): Extension {
  const n = indentWidth(lang);
  return [indentUnit.of(' '.repeat(n)), EditorState.tabSize.of(n)];
}

/** True when a drag carries files. Those drops are blocked: CodeMirror would read any dropped file as text, unchecked. */
export function dragHasFiles(ev: DragEvent): boolean {
  const dt = ev.dataTransfer;
  if (!dt) return false;
  return (dt.files?.length ?? 0) > 0 || Array.from(dt.types ?? []).includes('Files');
}

/**
 * The CodeMirror editor itself. This is the only file that imports `@codemirror/*` statically, so it and CodeMirror
 * land in one lazy chunk behind the `@defer` block in code-editor.ts. Never stores anything.
 */
@Component({
  selector: 'app-code-editor-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  styleUrl: './code-editor-host.scss',
  encapsulation: ViewEncapsulation.None,
  host: { class: 'code-editor-host' },
})
export class CodeEditorHost implements OnInit {
  private readonly i18n = inject(I18n);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly loader = inject(CODE_LANGUAGE_LOADER);
  private readonly injector = inject(Injector);

  readonly value = input.required<string>();
  readonly language = input.required<CodeLanguage>();
  readonly label = input.required<string>();
  readonly describedBy = input<string>('');
  readonly readonly = input(false);
  readonly lineNumbers = input(true);
  readonly wrap = input(false);
  readonly runShortcut = input(false);
  /** Taken over from the placeholder textarea when the editor replaces it (read once). */
  readonly selection = input<{ start: number; end: number } | null>(null);
  readonly autofocus = input(false);

  readonly valueChange = output<string>();
  readonly run = output<void>();

  /** Set when CodeMirror could not start in this browser; the wrapper then shows the plain box. */
  readonly failed = signal(false);

  private view: EditorView | undefined;
  private lastEmitted: string | null = null;
  private langToken = 0;
  private loadedLang: CodeLanguage | null = null;
  private readonly langConf = new Compartment();
  private readonly wrapConf = new Compartment();
  private readonly roConf = new Compartment();
  private readonly gutterConf = new Compartment();
  private readonly attrConf = new Compartment();
  private readonly phraseConf = new Compartment();

  constructor() {
    // Esc belongs to the editor (Esc then Tab leaves it; Esc closes find). CodeMirror handles it first, on the content
    // or the find panel; stopping it here keeps it from Morph's page-wide Esc handlers (the tour, the phone menu).
    const host = this.el.nativeElement;
    const stopEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') ev.stopPropagation();
    };
    host.addEventListener('keydown', stopEsc);
    inject(DestroyRef).onDestroy(() => {
      host.removeEventListener('keydown', stopEsc);
      this.view?.destroy();
      this.view = undefined;
    });
    // Outside changes (an example, a handoff) replace the document, in the undo history, so Ctrl+Z brings the old text back.
    effect(() => {
      const v = this.value();
      const view = this.view;
      if (!view || v === this.lastEmitted) return;
      if (view.state.doc.toString() === v) return;
      this.lastEmitted = v;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v }, annotations: [External.of(true), isolateHistory.of('full')] });
    });
    effect(() => this.reconfigure(this.wrapConf, this.wrap() ? EditorView.lineWrapping : []));
    effect(() => this.reconfigure(this.roConf, this.readOnlyExt(this.readonly())));
    effect(() => this.reconfigure(this.gutterConf, this.gutterExt(this.lineNumbers())));
    effect(() => this.reconfigure(this.attrConf, this.attrExt(this.label(), this.describedBy(), this.readonly())));
    effect(() => this.reconfigure(this.phraseConf, EditorState.phrases.of(codePhrases(this.i18n))));
    effect(() => {
      const lang = this.language();
      if (this.view && lang !== this.loadedLang) this.loadLang(lang);
    });
  }

  ngOnInit(): void {
    // Built here, not after render, so the editor replaces the placeholder textarea in the same frame.
    try {
      this.view = this.create();
    } catch {
      this.failed.set(true);
    }
  }

  focus(): void {
    this.view?.focus();
  }

  /** Opens the find panel and focuses its field (phones have no Ctrl+F). */
  openFind(): void {
    if (!this.view) return;
    openSearchPanel(this.view);
  }

  private create(): EditorView {
    const doc = this.value();
    this.lastEmitted = doc;
    const lang = this.language();
    const sel = this.selection();
    const clamp = (n: number) => Math.max(0, Math.min(doc.length, n));
    const state = EditorState.create({
      doc,
      selection: sel ? EditorSelection.single(clamp(sel.start), clamp(sel.end)) : undefined,
      extensions: [
        this.gutterConf.of(this.gutterExt(this.lineNumbers())),
        highlightActiveLine(),
        drawSelection(),
        history(),
        bracketMatching(),
        indentOnInput(),
        syntaxHighlighting(codeHighlighter),
        search({ top: true }),
        this.runKeys(),
        this.blockFileDrops(),
        keymap.of([...defaultKeymap, ...historyKeymap, ...searchKeymap, indentWithTab]),
        this.langConf.of(indentExt(lang)),
        this.wrapConf.of(this.wrap() ? EditorView.lineWrapping : []),
        this.roConf.of(this.readOnlyExt(this.readonly())),
        this.attrConf.of(this.attrExt(this.label(), this.describedBy(), this.readonly())),
        this.phraseConf.of(EditorState.phrases.of(codePhrases(this.i18n))),
        EditorView.editorAttributes.of({ class: 'morph-code' }),
        EditorView.updateListener.of((u) => this.onUpdate(u)),
      ],
    });
    const view = new EditorView({ state, parent: this.el.nativeElement });
    this.loadLang(lang, view);
    // The host is not in the page yet during ngOnInit, so focus right after this render, in the same task that removes
    // the placeholder textarea: no keystroke can land on the page body in between.
    if (this.autofocus()) afterNextRender(() => { if (this.view === view) view.focus(); }, { injector: this.injector });
    return view;
  }

  private onUpdate(u: ViewUpdate): void {
    if (!u.docChanged) return;
    if (u.transactions.some((t) => t.annotation(External))) return;
    const text = u.state.doc.toString();
    this.lastEmitted = text;
    this.valueChange.emit(text);
  }

  /** Ctrl/Cmd+Enter runs. Highest precedence: CodeMirror's default keymap uses Mod-Enter for "insert blank line". */
  private runKeys(): Extension {
    const go = () => {
      if (!this.runShortcut()) return false;
      this.run.emit();
      return true;
    };
    return Prec.highest(keymap.of([{ key: 'Mod-Enter', run: go, scope: 'editor search-panel' }, { mac: 'Ctrl-Enter', run: go, scope: 'editor search-panel' }]));
  }

  private blockFileDrops(): Extension {
    return Prec.highest(
      EditorView.domEventHandlers({
        drop: (ev) => {
          if (!dragHasFiles(ev)) return false;
          ev.preventDefault();
          return true;
        },
        dragover: (ev) => {
          if (!dragHasFiles(ev)) return false;
          ev.preventDefault();
          if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'none';
          return true;
        },
      }),
    );
  }

  private readOnlyExt(ro: boolean): Extension {
    return [EditorState.readOnly.of(ro)];
  }

  private gutterExt(on: boolean): Extension {
    return on ? [lineNumbers(), highlightActiveLineGutter()] : [];
  }

  private attrExt(label: string, describedBy: string, ro: boolean): Extension {
    const attrs: Record<string, string> = { 'aria-label': label, translate: 'no', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' };
    if (describedBy.trim()) attrs['aria-describedby'] = describedBy.trim();
    if (ro) attrs['aria-readonly'] = 'true';
    return EditorView.contentAttributes.of(attrs);
  }

  private reconfigure(conf: Compartment, ext: Extension): void {
    this.view?.dispatch({ effects: conf.reconfigure(ext) });
  }

  /** Loads the language pack. If it fails, the editor works without colours and says nothing: colours are only an aid. */
  private loadLang(lang: CodeLanguage, view = this.view): void {
    const token = ++this.langToken;
    this.loadedLang = lang;
    const unit = indentExt(lang);
    this.loader(lang).then(
      (support) => {
        if (token === this.langToken && this.view === view && view) view.dispatch({ effects: this.langConf.reconfigure([unit, support]) });
      },
      () => undefined,
    );
  }
}
