import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { FormFieldInfo, FormInfo, FormValue, ValueProblem, addsFont, checkValue, isFillable, isTextLike, sameValue } from './pdf-form-model';
import { describeChars } from './form-chars';
import { PdfToolService } from './pdf-tool.service';

export interface FormRequest {
  /** Field position to its new value; only fields the user changed. */
  values: Map<number, FormValue>;
  flatten: boolean;
}

/** "Fill form" mode: lists the AcroForm fields of a PDF, lets the user fill them and saves the result as a new file. */
@Component({
  selector: 'app-form-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './form-panel.html',
  styleUrl: './form-panel.scss',
})
export class FormPanel {
  private readonly tool = inject(PdfToolService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly i18n = inject(I18n);

  readonly file = input.required<Blob>();
  readonly busy = input(false);
  /** Another PDF is being tried out: the fields stay usable, but nothing is saved now. */
  readonly blocked = input(false);
  readonly apply = output<FormRequest>();
  readonly cancel = output<void>();
  /** Something changed since the last save, so an earlier result is out of date. */
  readonly edited = output<void>();

  protected readonly info = signal<FormInfo | null>(null);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  /** Edited values by field id. Changed in place and announced through `rev`, so a keystroke does not copy the whole record. */
  private vals: Record<number, FormValue> = {};
  private readonly rev = signal(0);
  protected readonly flatten = signal(false);

  protected readonly fillable = computed(() => (this.info()?.fields ?? []).filter(isFillable));
  protected readonly hasText = computed(() => this.fillable().some(isTextLike));
  protected readonly readOnly = computed(() => (this.info()?.fields ?? []).filter((f) => f.kind !== 'skipped' && f.readOnly));
  protected readonly skipped = computed(() => (this.info()?.fields ?? []).filter((f) => f.kind === 'skipped'));
  protected readonly problems = computed(() => {
    const out = new Map<number, ValueProblem>();
    this.rev();
    const v = this.vals;
    for (const f of this.fillable()) {
      // Only what the person changed is checked: an old value already in the file is left alone and is never rewritten.
      if (!(f.id in v) || sameValue(v[f.id], f.value)) continue;
      const p = checkValue(f, v[f.id]);
      if (p) out.set(f.id, p);
    }
    return out;
  });
  protected readonly changed = computed(() => {
    this.rev();
    const v = this.vals;
    return this.fillable().filter((f) => f.id in v && !sameValue(v[f.id], f.value));
  });
  protected readonly hasSignatures = computed(() => (this.info()?.fields ?? []).some((f) => f.skip === 'signature'));
  protected readonly signatureWarning = computed(() => this.hasSignatures() && (this.flatten() || this.changed().length > 0));
  protected readonly passwordFilled = computed(() => !this.flatten() && this.changed().some((f) => f.password));
  /** A flattened form has only stars for its passwords, typed now or already in the file. */
  protected readonly passwordLost = computed(() => this.flatten() && ((this.info()?.fields ?? []).some((f) => f.stored) || this.changed().some((f) => f.password)));
  /** The saved form stays editable and gets the font for letters beyond Western European. */
  protected readonly fontAdded = computed(() => !this.flatten() && this.changed().some((f) => !this.problems().has(f.id) && addsFont(f, this.vals[f.id])));
  protected readonly canApply = computed(() => !this.busy() && !this.blocked() && !this.loading() && this.info() !== null && this.problems().size === 0 && (this.changed().length > 0 || this.flatten()));

  private seq = 0;
  private ctrl: AbortController | null = null;

  constructor() {
    effect(() => void this.load(this.file()));
    inject(DestroyRef).onDestroy(() => {
      this.seq++;
      // Stopping ends the worker, and with it the check of another PDF that waits there. Then this reading just runs out.
      if (!this.blocked()) this.ctrl?.abort();
    });
  }

  private async load(file: Blob) {
    this.ctrl?.abort();
    const ctrl = (this.ctrl = new AbortController());
    const n = ++this.seq;
    this.info.set(null);
    this.vals = {};
    this.rev.update((n) => n + 1);
    this.loadError.set(null);
    this.loading.set(true);
    try {
      const info = await this.tool.readForm(file, { signal: ctrl.signal });
      if (n === this.seq) this.info.set(info);
    } catch (e) {
      if (e instanceof ToolAbortedError || n !== this.seq) return;
      this.loadError.set(this.i18n.t(e instanceof Error ? e.message : 'The form in this PDF could not be read.'));
    } finally {
      if (n === this.seq) this.loading.set(false);
    }
  }

  protected valueOf(f: FormFieldInfo): FormValue {
    this.rev();
    return this.vals[f.id] ?? f.value;
  }

  protected text(f: FormFieldInfo): string {
    const v = this.valueOf(f);
    return typeof v === 'string' ? v : Array.isArray(v) ? (v[0] ?? '') : '';
  }

  protected list(f: FormFieldInfo): string[] {
    const v = this.valueOf(f);
    return Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : [];
  }

  protected set(f: FormFieldInfo, v: FormValue) {
    this.vals[f.id] = v;
    this.rev.update((n) => n + 1);
    this.edited.emit();
  }

  protected setFlatten(on: boolean) {
    this.flatten.set(on);
    this.edited.emit();
  }

  /** Goes to the first field that keeps the form from being saved. */
  protected showProblem() {
    const id = this.problems().keys().next().value;
    if (id !== undefined) this.host.nativeElement.querySelector<HTMLElement>(`#ff-${id}`)?.focus();
  }

  protected setSelect(f: FormFieldInfo, el: HTMLSelectElement) {
    this.set(f, Array.from(el.selectedOptions, (o) => o.value).filter((x) => x !== ''));
  }

  protected label(f: FormFieldInfo): string {
    return f.name || this.i18n.t('Unnamed field {n}', { n: f.id + 1 });
  }

  protected where(f: FormFieldInfo): string {
    return f.page ? this.i18n.t('Page {n}', { n: f.page }) : '';
  }

  protected skipLabel(f: FormFieldInfo): string {
    return this.i18n.t(f.skip === 'signature' ? 'Signature field' : f.skip === 'button' ? 'Button' : 'Unsupported field type');
  }

  protected problemText(f: FormFieldInfo): string {
    const p = this.problems().get(f.id);
    if (!p) return '';
    if (p.kind === 'chars') return this.i18n.t('These characters cannot be saved in this field: {chars}.', { chars: describeChars(p.chars) });
    if (p.kind === 'length') return this.i18n.t('Too long: at most {n} characters.', { n: p.max });
    return this.i18n.t('Choose one of the listed options.');
  }

  /** The tooltip of a field, shown as a hint unless it only repeats the name. */
  protected tip(f: FormFieldInfo): string {
    return f.tooltip && f.tooltip !== f.name ? f.tooltip : '';
  }

  protected hintId(f: FormFieldInfo): string {
    return `ff-${f.id}-hint`;
  }

  protected submit() {
    if (!this.canApply()) return;
    const values = new Map<number, FormValue>();
    for (const f of this.changed()) values.set(f.id, this.vals[f.id]);
    this.apply.emit({ values, flatten: this.flatten() });
  }
}
