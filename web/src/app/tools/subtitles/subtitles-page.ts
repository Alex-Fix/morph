import { ChangeDetectionStrategy, Component, ElementRef, HostListener, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { FileHandoff } from '../../core/files/file-handoff';
import { firstFile } from '../../core/files/first-file';
import { rejectedFileText } from '../../core/files/rejected-file';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { FileDrop } from '../../shared/file-drop';
import { FullscreenToggle } from '../../shared/fullscreen';
import { resultView } from '../../shared/result-view';
import { FALLBACK_ENCODINGS, decodeSubtitleBytes } from './subtitle-encoding';
import { parseSubtitles } from './subtitle-parse';
import { editAreaId, editButtonId, firstTime, lossNotice, parseNumber, statsInputExt } from './subtitle-page-logic';
import { Adjust, MAX_FACTOR, MIN_FACTOR, Stretch, adjustCues, checkCues, fpsFactor } from './subtitle-timing';
import { Cue, FORMATS, MAX_INPUT, Notice, SubFormat, SubtitleDoc, SubtitleError, formatFor, parseClock, stripTags } from './subtitle-types';
import { outputName, writeSubtitles } from './subtitle-write';

type StretchMode = 'none' | 'fps' | 'factor' | 'sync';
type Unit = 's' | 'ms';

export const FPS_PRESETS: readonly number[] = [23.976, 24, 25, 29.97, 30];
/** The cue table shows this many rows; the file always contains all of them. */
const ROWS = 200;
const FORMAT_NAMES: Record<SubFormat, string> = { srt: 'SRT', vtt: 'WebVTT (.vtt)', ass: 'ASS (.ass)' };

const num = parseNumber;

/** Subtitles: open or paste SRT, WebVTT or ASS, fix the timing, convert, copy or download. Everything stays on this device. */
@Component({
  selector: 'app-subtitles-page',
  imports: [FormsModule, FileDrop, FullscreenToggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './subtitles-page.html',
  styleUrl: './subtitles-page.scss',
})
export class SubtitlesPage {
  private readonly stats = inject(StatsService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** Stats actions already recorded for the loaded file (see `record`). */
  private readonly recorded = new Set<string>();
  protected readonly editAreaId = editAreaId;
  protected readonly editButtonId = editButtonId;
  protected readonly i18n = inject(I18n);
  protected readonly formats = FORMATS;
  protected readonly formatName = (f: SubFormat) => FORMAT_NAMES[f];
  protected readonly encodings = FALLBACK_ENCODINGS;
  protected readonly fpsPresets = FPS_PRESETS;
  protected readonly maxRows = ROWS;
  protected readonly time = formatFor;

  // Source: bytes of a file (decoded with the chosen encoding) or typed/pasted text.
  protected readonly fileName = signal<string | null>(null);
  protected readonly bytes = signal<Uint8Array | null>(null);
  protected readonly typed = signal('');
  protected readonly encoding = signal('auto');
  protected readonly check = new FileCheck();
  private readonly view = resultView();
  /** Why the last chosen file was not opened. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly copied = signal(false);

  // Output and timing
  protected readonly target = signal<SubFormat | 'same'>('same');
  protected readonly shift = signal('0');
  protected readonly unit = signal<Unit>('s');
  protected readonly stretchMode = signal<StretchMode>('none');
  protected readonly fpsFrom = signal(23.976);
  protected readonly fpsTo = signal(25);
  protected readonly factorText = signal('1');
  protected readonly syncFirst = signal('');
  protected readonly syncLast = signal('');
  protected readonly strip = signal(false);
  protected readonly dropEmpty = signal(false);
  protected readonly crlf = signal(false);

  // Edits to single subtitles (by id) and the one being edited.
  protected readonly edits = signal<ReadonlyMap<number, string>>(new Map());
  protected readonly editing = signal<number | null>(null);

  protected readonly decoded = computed(() => {
    const b = this.bytes();
    return b ? decodeSubtitleBytes(b, this.encoding()) : null;
  });
  protected readonly text = computed(() => this.decoded()?.text ?? this.typed());

  protected readonly parsed = computed((): { doc: SubtitleDoc | null; error: string | null } => {
    const t = this.text();
    if (!t.trim()) return { doc: null, error: this.bytes() ? 'There is nothing to convert yet.' : null };
    try {
      return { doc: parseSubtitles(t), error: null };
    } catch (e) {
      return { doc: null, error: e instanceof SubtitleError ? e.message : 'Could not read these subtitles.' };
    }
  });
  protected readonly detected = computed(() => this.parsed().doc?.format ?? null);
  protected readonly outFormat = computed((): SubFormat => { const t = this.target(); return t === 'same' ? (this.detected() ?? 'srt') : t; });

  private readonly sourceCues = computed((): Cue[] => {
    const doc = this.parsed().doc;
    if (!doc) return [];
    const e = this.edits();
    return doc.cues.map((c) => (e.has(c.id) ? { ...c, text: e.get(c.id)! } : c));
  });

  /** The timing options as typed, with the problems found while reading the fields. */
  private readonly adjust = computed((): { a: Adjust; notices: Notice[] } => {
    const notices: Notice[] = [];
    const sh = num(this.shift());
    if (sh === null && this.shift().trim() !== '') notices.push({ text: 'The shift is not a number. It was not applied.' });
    const shiftMs = Math.round((sh ?? 0) * (this.unit() === 's' ? 1000 : 1));
    let stretch: Stretch = { kind: 'none' };
    const mode = this.stretchMode();
    if (mode === 'fps') {
      const f = fpsFactor(this.fpsFrom(), this.fpsTo());
      if (f !== null && f !== 1) stretch = { kind: 'factor', factor: f };
    } else if (mode === 'factor') {
      const f = num(this.factorText());
      if (f === null) notices.push({ text: 'The stretch factor is not a number. It was not applied.' });
      else if (f !== 1) stretch = { kind: 'factor', factor: f };
    } else if (mode === 'sync') {
      const first = parseClock(this.syncFirst());
      const last = parseClock(this.syncLast());
      if (first === null || last === null) {
        if (this.syncFirst().trim() || this.syncLast().trim()) notices.push({ text: 'Enter both times like 0:01:02.5 or 62.5. Sync was not applied.' });
      } else stretch = { kind: 'sync', firstAt: first, lastAt: last };
    }
    return { a: { shiftMs: shiftMs, stretch, stripTags: this.strip(), dropEmpty: this.dropEmpty() }, notices };
  });

  protected readonly result = computed(() => {
    const { a, notices } = this.adjust();
    const r = adjustCues(this.sourceCues(), a);
    return { cues: r.cues, notices: [...notices, ...r.notices, ...checkCues(r.cues)] };
  });
  protected readonly notices = computed(() => [...(this.parsed().doc?.notices ?? []), ...lossNotice(this.parsed().doc, this.outFormat()), ...this.result().notices]);
  protected readonly output = computed(() => (this.parsed().doc ? writeSubtitles(this.result().cues, this.outFormat(), { eol: this.crlf() ? 'crlf' : 'lf' }) : ''));
  protected readonly rows = computed(() => this.result().cues.slice(0, ROWS));
  /** Explains the tags when the preview shows some as they are written. */
  protected readonly tagHint = computed(() => (this.rows().some((c) => stripTags(c.text) !== c.text)
    ? this.i18n.t('Tags such as <i> mark formatting. Tick “Remove formatting tags” to leave them out.') : ''));
  /** Set by the paste event, which comes just before the text changes. */
  protected pasting = false;
  /** Subtitles were pasted (not typed). */
  private readonly pasted = signal(false);
  /** A file is open or subtitles were pasted, so the drop zone gives way to one line. Not while typing: the text box would jump under the caret. */
  protected readonly name = computed(() => this.fileName() ?? (this.pasted() ? this.i18n.t('Pasted text') : null));
  protected readonly detail = computed(() => { const b = this.bytes(); return b ? this.size(b.length) : ''; });
  protected readonly hasSource = computed(() => this.bytes() !== null || this.typed().trim() !== '');

  private readonly fileDrop = viewChild.required(FileDrop);

  constructor() {
    const held = inject(FileHandoff).take('subtitles');
    if (held) void this.load(held[0]);
  }

  protected onFiles(files: File[]) {
    void this.load(firstFile(files, (f) => /\.(srt|vtt|ass|ssa|txt)$/i.test(f.name))!);
  }

  /** Pasting a file anywhere on the page (not into a text box) loads it. */
  @HostListener('document:paste', ['$event'])
  protected onPaste(ev: ClipboardEvent) {
    const f = ev.clipboardData?.files?.[0];
    if (f) { ev.preventDefault(); void this.load(f); }
  }

  /** The new file has to hold subtitles before it takes the place of the open one. */
  private async load(f: File) {
    this.view.start();
    this.rejected.set(null);
    const tried = await this.check.check(() => this.read(f));
    if (tried === OVERTAKEN) return;
    if (typeof tried === 'string') {
      this.rejected.set(rejectedFileText(this.i18n, f.name, this.i18n.t(tried), this.name() ?? undefined));
      this.view.error();
      return;
    }
    this.view.cancel();
    this.reset();
    this.fileName.set(f.name);
    this.typed.set('');
    this.pasted.set(false);
    this.bytes.set(tried);
  }

  /** The bytes of a file with subtitles, or what is wrong with it. */
  private async read(f: File): Promise<Uint8Array | string> {
    if (f.size === 0) return 'That file is empty.';
    if (f.size > MAX_INPUT) return 'This file is too large for this page (limit 5 MB).';
    let b: Uint8Array;
    try {
      b = new Uint8Array(await f.arrayBuffer());
    } catch {
      return 'This file could not be read.';
    }
    try {
      parseSubtitles(decodeSubtitleBytes(b, 'auto').text);
      return b;
    } catch (e) {
      return e instanceof SubtitleError ? e.message : 'Could not read these subtitles.';
    }
  }

  protected setTyped(v: string) {
    this.check.cancel();
    this.rejected.set(null);
    const pasting = this.pasting;
    this.reset();
    this.fileName.set(null);
    this.bytes.set(null);
    this.typed.set(v);
    if (pasting && this.parsed().doc) this.pasted.set(true);
    else if (!v.trim()) this.pasted.set(false);
  }

  protected startOver() {
    this.clear();
    // The button is gone now, so the focus goes to the first thing to do.
    this.fileDrop().focus();
  }

  private clear() {
    this.check.cancel();
    this.rejected.set(null);
    this.fileName.set(null);
    this.bytes.set(null);
    this.typed.set('');
    this.pasted.set(false);
    this.reset();
  }

  private reset() {
    this.pasting = false;
    this.encoding.set('auto');
    this.edits.set(new Map());
    this.editing.set(null);
    this.recorded.clear();
  }

  /** A new encoding can change the text and the cue order, so edits (kept by cue number) no longer fit. */
  protected setEncoding(v: string) {
    this.rejected.set(null);
    this.encoding.set(v);
    this.edits.set(new Map());
    this.editing.set(null);
  }

  protected startEdit(id: number) {
    this.editing.set(id);
    this.focusLater(editAreaId(id));
  }

  protected stopEdit(id: number) {
    this.editing.set(null);
    this.focusLater(editButtonId(id));
  }

  /** Escape closes the editor like Done: the typed text is already applied, and Undo edit takes it back. */
  protected escapeEdit(ev: Event, id: number) {
    if (this.editing() !== id || (ev as KeyboardEvent).isComposing) return;
    ev.stopPropagation();
    this.stopEdit(id);
  }

  private focusLater(elId: string) {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(`#${elId}`)?.focus(), { injector: this.injector });
  }

  protected setEdit(id: number, value: string) {
    const m = new Map(this.edits());
    m.set(id, value);
    this.edits.set(m);
  }

  protected resetEdit(id: number) {
    const m = new Map(this.edits());
    m.delete(id);
    this.edits.set(m);
    this.stopEdit(id);
  }

  protected resetTiming() {
    this.shift.set('0');
    this.stretchMode.set('none');
    this.strip.set(false);
    this.dropEmpty.set(false);
  }

  protected useFirstLast() {
    const c = this.sourceCues();
    if (c.length < 2) return;
    this.syncFirst.set(formatFor('vtt', Math.min(...c.map((x) => x.start))));
    this.syncLast.set(formatFor('vtt', Math.max(...c.map((x) => x.start))));
  }

  protected size(n: number): string {
    return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
  }

  protected readonly factorRange = `${MIN_FACTOR} - ${MAX_FACTOR}`;

  /**
   * Stats: Copy and Download are different actions, so each is recorded once per loaded file and output format
   * (pressing Copy again, or changing only timing options, adds nothing). The extension is whitelisted.
   */
  private record(action: 'copy' | 'download') {
    const from = this.detected();
    if (!from) return;
    const out = this.outFormat();
    if (!firstTime(this.recorded, `${action}:${out}`)) return;
    void this.stats.record({ tool: 'subtitles', converter: `${from}-${out}`, inputExt: statsInputExt(this.fileName(), from), outputExt: out, sizeBytes: this.bytes()?.length ?? this.typed().length });
  }

  protected async copy() {
    await copyText(this.output());
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    this.record('copy');
  }

  protected download() {
    const blob = new Blob([this.output()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outputName(this.fileName(), this.outFormat());
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.record('download');
  }
}
