import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { formatBytes } from '../../core/offline/offline';
import { OfflineService } from '../../core/offline/offline.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { ResultArea, resultView } from '../../shared/result-view';
import { NOTES_OFFLINE, notesErrorText } from './notes-errors';
import { noteLength, noteName, noteTime, notesFileName, range, rollOf, rollX, toList, ROLL_ROW } from './notes-format';
import { toMidi } from './notes-midi';
import { NOTES_MODEL } from './notes-model';
import { toMusicXml } from './notes-musicxml';
import { NotesPlayer } from './notes-player';
import { STAFF, Staff } from './notes-staff';
import { MAX_BPM, MIN_BPM, guessTempo, readBpm } from './notes-tempo';
import { FoundNotes, NotesKind, NotesToolService } from './notes-tool.service';
import { PIANO_BYTES, PIANO_MEMORY } from './piano-model';
import { toPianoXml } from './piano-musicxml';
import { PIANO_PDF } from './piano-pdf';
import { ORT_WASM_BYTES } from './stt-assets';
import { formatSpan } from './stt-audio';
import { secondsLeft } from './stt-progress';

type Phase = 'idle' | 'reading' | 'loading' | 'running';
type Ext = 'txt' | 'mid' | 'musicxml' | 'pdf';
type Link = Exclude<Ext, 'pdf'>;
interface Download { url: string; name: string }

/** Rows of the list on the page; the files have every note. */
const MAX_ROWS = 200;
/** Bars drawn on the page. Drawing runs on the page itself, so a long piece would freeze it. */
export const MAX_STAFF_BARS = 64;
const REDRAW_MS = 300;
/** The tempo in the MIDI file of a piano: it only says how time is counted. The recording keeps its own time. */
const PIANO_MIDI_BPM = 120;
/** Chords have many tones at once. */
const PIANO_LEVEL = 0.12;

@Component({
  selector: 'app-notes-panel',
  imports: [ResultArea],
  providers: [NotesToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './notes-panel.html',
  styleUrls: ['../../shared/tool-page.scss', './notes-panel.scss'],
})
export class NotesPanel {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  private readonly tool = inject(NotesToolService);
  private readonly doc = inject(DOCUMENT);
  private readonly makeStaff = inject(STAFF);
  private readonly makePdf = inject(PIANO_PDF);
  protected readonly offline = inject(OfflineService);
  protected readonly i18n = inject(I18n);

  readonly file = input.required<File>();
  /** The part to analyse, in seconds; null means from the start or to the end. */
  readonly start = input<number | null>(null);
  readonly end = input<number | null>(null);
  /** The length of the file, when the page knows it. */
  readonly duration = input<number | null>(null);
  /** The page found a problem with the times, so nothing can start. */
  readonly blocked = input(false);
  readonly busyChange = output<boolean>();
  /** The notes start to play, so the page stops the recording. */
  readonly playStart = output<void>();

  protected readonly supported = this.tool.supported;
  protected readonly minBpm = MIN_BPM;
  protected readonly maxBpm = MAX_BPM;
  protected readonly maxRows = MAX_ROWS;
  protected readonly maxBars = MAX_STAFF_BARS;
  protected readonly row = ROLL_ROW;
  protected readonly name = noteName;
  protected readonly length = noteLength;
  protected readonly kinds: readonly { id: NotesKind; name: string }[] = [{ id: 'melody', name: 'One voice' }, { id: 'piano', name: 'Piano (accurate)' }];
  protected readonly kind = signal<NotesKind>('melody');
  protected readonly firstSize = computed(() => formatBytes(ORT_WASM_BYTES + (this.kind() === 'piano' ? PIANO_BYTES : NOTES_MODEL.bytes)));
  protected readonly memory = formatBytes(PIANO_MEMORY);
  protected readonly tightMemory = this.tool.tightMemory;

  /** null until it is known. */
  protected readonly saved = signal<boolean | null>(null);
  protected readonly phase = signal<Phase>('idle');
  protected readonly fraction = signal(0);
  protected readonly bytes = signal({ done: 0, total: 1 });
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<FoundNotes | null>(null);
  /** The tempo before rounding, so that Half and then Double gives the same number again. */
  private readonly exactBpm = signal(100);
  protected readonly bpm = computed(() => Math.round(this.exactBpm()));
  protected readonly bpmBad = signal(false);
  /** For screen readers: the tempo after Half or Double. */
  protected readonly tempoSaid = signal('');
  protected readonly downloads = signal<Record<Link, Download> | null>(null);
  protected readonly pdfState = signal<'idle' | 'making' | 'failed'>('idle');
  /** When the search started, and how long it took up to the last sign of progress. */
  private readonly elapsed = signal(0);
  protected readonly position = signal<number | null>(null);
  protected readonly staffShown = signal(false);
  protected readonly staffState = signal<'idle' | 'drawing' | 'done' | 'failed'>('idle');
  protected readonly bars = signal(0);
  private readonly staffHost = viewChild<ElementRef<HTMLElement>>('staff');
  private readonly rollBox = viewChild<ElementRef<HTMLElement>>('rollBox');

  protected readonly busy = computed(() => this.phase() !== 'idle');
  protected readonly notes = computed(() => this.result()?.notes ?? []);
  protected readonly rows = computed(() => this.notes().slice(0, MAX_ROWS).map((n) => ({ ...n, at: noteTime(n.start + (this.result()?.offset ?? 0)) })));
  protected readonly roll = computed(() => { const r = this.result(); return r?.notes.length ? rollOf(r.notes, r.seconds, r.offset) : null; });
  protected readonly playX = computed(() => { const p = this.position(); return p === null ? null : rollX(p); });
  protected readonly pct = computed(() => Math.round((this.phase() === 'loading' ? this.bytes().done / this.bytes().total : this.fraction()) * 100));
  protected readonly loadText = computed(() => this.i18n.t('{done} of {all}', { done: formatBytes(this.bytes().done), all: formatBytes(this.bytes().total) }));
  protected readonly left = computed(() => { const s = this.kind() === 'piano' ? secondsLeft(this.fraction(), this.elapsed()) : null; return s ? formatSpan(s) : ''; });
  protected readonly piano = computed(() => this.result()?.piano ?? null);
  protected readonly stage = computed(() => ({ idle: '', reading: 'Reading the sound…', loading: 'Getting the engine that finds notes…', running: 'Finding notes…' })[this.phase()]);
  protected readonly summary = computed(() => {
    const notes = this.notes();
    if (!notes.length) return '';
    const { low, high } = range(notes);
    return this.i18n.t('Notes: {count}, from {low} to {high}', { count: notes.length, low: noteName(low), high: noteName(high) });
  });

  private abort?: AbortController;
  private readonly player = new NotesPlayer((s) => { this.position.set(s); this.follow(s); });
  private readonly sent = new Set<Ext>();
  private staff: { host: HTMLElement; osmd: Staff } | null = null;
  private drawId = 0;
  private drawTimer?: ReturnType<typeof setTimeout>;
  private drawnWidth = 0;

  constructor() {
    void this.checkSaved();
    effect(() => this.busyChange.emit(this.busy()));
    // A different file or a different part makes the old result stale.
    effect(() => { this.file(); this.start(); this.end(); untracked(() => { if (!this.busy()) this.clear(); }); });
    // The staff wraps to the width of its box, so a turned phone or a resized window draws it again.
    effect((onCleanup) => {
      const host = this.staffHost()?.nativeElement;
      if (!host) return;
      untracked(() => this.redraw(0));
      if (typeof ResizeObserver === 'undefined') return;
      const watch = new ResizeObserver(() => { if (this.drawnWidth && Math.abs(host.clientWidth - this.drawnWidth) > 4) this.redraw(REDRAW_MS); });
      watch.observe(host);
      onCleanup(() => watch.disconnect());
    });
    inject(DestroyRef).onDestroy(() => { this.abort?.abort(); this.tool.release(); this.player.dispose(); this.clear(); });
  }

  private async checkSaved() {
    const kind = this.kind();
    const saved = await this.tool.saved(kind);
    if (kind === this.kind()) this.saved.set(saved);
  }

  protected setKind(kind: NotesKind) {
    if (this.busy() || kind === this.kind()) return;
    this.kind.set(kind);
    this.saved.set(null);
    this.clear();
    void this.checkSaved();
  }

  /** For the page: the recording starts to play. */
  stopPlaying(): void { this.player.stop(); }

  protected cancel() { this.abort?.abort(); }

  protected async run() {
    if (this.busy() || this.blocked()) return;
    this.view.start();
    const ctrl = (this.abort = new AbortController());
    this.clear();
    this.fraction.set(0);
    this.bytes.set({ done: 0, total: 1 });
    this.phase.set('reading');
    setTimeout(() => this.doc.getElementById('np-progress')?.focus());
    const file = this.file();
    let started = 0;
    this.elapsed.set(0);
    try {
      const found = await this.tool.find({ file, start: this.start(), end: this.end(), duration: this.duration() }, {
        signal: ctrl.signal,
        onStage: (s) => { this.phase.set(s); started = Date.now(); },
        onBytes: (done, total) => this.bytes.set({ done, total }),
        onProgress: (f) => { this.fraction.set(f); this.elapsed.set(Date.now() - started); },
      }, this.kind());
      if (!found.notes.length) this.error.set(this.kind() === 'piano' ? 'No clear notes found. Try a recording of a piano with less noise.' : 'No clear notes found. Try a recording with one voice or instrument and less noise.');
      else {
        this.exactBpm.set(found.piano ? PIANO_MIDI_BPM : guessTempo(found.notes));
        this.result.set(found);
        this.makeDownloads();
      }
    } catch (e) {
      if (!(e instanceof ToolAbortedError)) this.error.set(await this.explain(e));
    } finally {
      this.phase.set('idle');
      this.abort = undefined;
      void this.checkSaved();
      if (this.result()) this.view.show();
      else {
        if (this.error()) this.view.error();
        else this.view.cancel();
        this.focusIfLost(this.error() ? 'np-error' : 'np-start');
      }
    }
  }

  /** Being offline explains a failed download only, not a file that cannot be read or a lack of memory. */
  private async explain(e: unknown): Promise<string> {
    const download = e instanceof ToolError && e.kind === 'interrupted';
    return download && !this.offline.online() && !(await this.tool.saved(this.kind())) ? NOTES_OFFLINE : notesErrorText(e);
  }

  /** Cancel is gone with the progress. A person who went on to something else keeps the focus there. */
  private focusIfLost(id: string) {
    setTimeout(() => {
      const active = this.doc.activeElement;
      const target = this.doc.getElementById(id);
      if (!active || active.contains(target)) target?.focus({ preventScroll: true });
    });
  }

  protected togglePlay() {
    if (this.position() !== null) { this.player.stop(); return; }
    this.playStart.emit();
    this.player.play(this.notes(), this.piano() ? PIANO_LEVEL : undefined);
  }

  /** Keeps the moving line in view, without moving the page. */
  private follow(s: number | null) {
    const box = this.rollBox()?.nativeElement;
    if (!box || s === null) return;
    const x = rollX(s);
    if (x < box.scrollLeft || x > box.scrollLeft + box.clientWidth - 24) box.scrollLeft = x - 24;
  }

  /** While typing, a good tempo is used at once and a bad one is only the start of a number: "1" on the way to "120". */
  protected onBpm(ev: Event) {
    const v = readBpm((ev.target as HTMLInputElement).value);
    if (v !== null) { this.bpmBad.set(false); this.setBpm(v); }
  }
  /** Typing is over. An empty field gets the last good tempo back. */
  protected onBpmDone(ev: Event) {
    const el = ev.target as HTMLInputElement;
    if (!el.value.trim() && !el.validity?.badInput) el.value = String(this.bpm());
    this.bpmBad.set(readBpm(el.value) === null);
  }
  /** The buttons stay focusable at the end of the range (aria-disabled), so the keyboard does not lose its place. */
  protected scaleBpm(k: number) {
    const exact = this.exactBpm() * k;
    const v = readBpm(exact);
    if (v === null) return;
    this.bpmBad.set(false);
    this.setBpm(exact);
    this.tempoSaid.set(this.i18n.t('Tempo: {bpm} beats per minute', { bpm: v }));
  }
  protected canScale(k: number): boolean { return readBpm(this.exactBpm() * k) !== null; }
  private setBpm(exact: number) {
    const before = this.bpm();
    this.exactBpm.set(exact);
    if (this.bpm() === before) return;
    this.makeDownloads();
    if (this.staffShown()) this.redraw(REDRAW_MS);
  }

  protected toggleStaff() { this.staffShown.update((x) => !x); }

  private redraw(delay: number) {
    clearTimeout(this.drawTimer);
    this.drawTimer = setTimeout(() => void this.draw(), delay);
  }

  private async draw() {
    const host = this.staffHost()?.nativeElement;
    const notes = this.notes();
    if (!host || !notes.length) return;
    const id = ++this.drawId;
    this.staffState.set('drawing');
    try {
      const { xml, bars } = this.sheet(MAX_STAFF_BARS);
      if (this.staff?.host !== host) { const osmd = await this.makeStaff(host); if (id !== this.drawId) return; this.staff = { host, osmd }; }
      await this.staff.osmd.load(xml);
      if (id !== this.drawId) return;
      this.staff.osmd.render();
      this.drawnWidth = host.clientWidth;
      this.bars.set(bars);
      this.staffState.set('done');
    } catch {
      if (id === this.drawId) this.staffState.set('failed');
    }
  }

  private sheet(maxBars?: number): { xml: string; bars: number } {
    const piano = this.piano();
    return piano ? { xml: toPianoXml(piano.score, maxBars), bars: piano.score.bars.length } : toMusicXml(this.notes(), this.bpm(), maxBars);
  }

  /** The PDF is made when someone asks for it: it draws every bar once more, on paper. */
  protected async savePdf() {
    const result = this.result();
    if (!result?.piano || this.pdfState() === 'making') return;
    this.pdfState.set('making');
    try {
      const { xml } = this.sheet();
      // The page shows the status before the drawing keeps it busy.
      await new Promise((r) => setTimeout(r, 30));
      const pdf = await this.makePdf(this.doc, async (host) => { const osmd = await this.makeStaff(host, 'A4'); await osmd.load(xml); osmd.render(); }, this.i18n.t('Draft made from a recording with Morph'));
      if (this.result() !== result) return;
      const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
      const link = this.doc.createElement('a');
      link.href = url;
      link.download = notesFileName(this.file().name, 'pdf');
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      this.onDownload('pdf');
      this.pdfState.set('idle');
    } catch {
      if (this.result() === result) this.pdfState.set('failed');
    }
  }

  private makeDownloads() {
    this.revoke();
    const r = this.result();
    if (!r) return;
    const name = this.file().name;
    const mk = (body: BlobPart, type: string, ext: Link): Download => ({ url: URL.createObjectURL(new Blob([body], { type })), name: notesFileName(name, ext) });
    const head: [string, string, string] = [this.i18n.t('Start'), this.i18n.t('Length (seconds)'), this.i18n.t('Note')];
    this.downloads.set({
      mid: mk(toMidi(r.notes, this.bpm(), r.piano?.pedals), 'audio/midi', 'mid'),
      musicxml: mk(this.sheet().xml, 'application/vnd.recordare.musicxml+xml', 'musicxml'),
      txt: mk(toList(r.notes, head, r.offset), 'text/plain;charset=utf-8', 'txt'),
    });
  }

  /** Counts a kind of file once per result. The list was counted when the notes were found. */
  protected onDownload(ext: 'mid' | 'musicxml' | 'pdf') {
    if (this.sent.has(ext)) return;
    this.sent.add(ext);
    this.tool.exported(this.file(), ext);
  }

  private revoke() {
    const d = this.downloads();
    if (d) for (const x of Object.values(d)) URL.revokeObjectURL(x.url);
    this.downloads.set(null);
  }

  private clear() {
    clearTimeout(this.drawTimer);
    this.drawId++;
    this.player.stop();
    this.revoke();
    this.sent.clear();
    this.staff = null;
    this.drawnWidth = 0;
    this.staffShown.set(false);
    this.staffState.set('idle');
    this.pdfState.set('idle');
    this.result.set(null);
    this.error.set(null);
    this.bpmBad.set(false);
    this.tempoSaid.set('');
  }
}
