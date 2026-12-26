import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { formatBytes } from '../../core/offline/offline';
import { OfflineService } from '../../core/offline/offline.service';
import { ToolAbortedError, ToolError } from '../../core/tool-runner/tool-runner';
import { FullscreenToggle } from '../../shared/fullscreen';
import { ResultArea, resultView } from '../../shared/result-view';
import { NOTES_OFFLINE, notesErrorText } from './notes-errors';
import { BarRange, KEY_CHOICES, TIME_SIGNATURES, TimeSignature, chosenKey, heardBar, heardBars, keyLabel, loopOf, metreOf, placeMelody, placeOfBar, steadyBars } from './notes-bars';
import { NotesBarRow } from './notes-bar-row';
import { noteLength, noteName, noteTime, notesFileName, notesTitle, range, rollOf, rollX, toList, ROLL_ROW } from './notes-format';
import { toMidi } from './notes-midi';
import { NOTES_MODEL } from './notes-model';
import { toMusicXml } from './notes-musicxml';
import { NotesPlayback, Plan } from './notes-playback';
import { Dynamics, Pedal, soundOf } from './notes-sound';
import { NotesSheet, SheetMusic } from './notes-sheet';
import { writtenMelody, writtenPiano } from './notes-sheet-index';
import { STAFF } from './notes-staff';
import { MAX_BPM, MIN_BPM, guessTempo, readBpm } from './notes-tempo';
import { FoundNotes, NotesKind, NotesToolService } from './notes-tool.service';
import { NotesTransport } from './notes-transport';
import { PIANO_BYTES, PIANO_MEMORY } from './piano-model';
import { PianoNote } from './piano-notes';
import { toPianoXml } from './piano-musicxml';
import { usualMetre } from './piano-bars';
import { findKey } from './piano-key';
import { PIANO_PDF } from './piano-pdf';
import { SAMPLES_FILE } from './piano-samples';
import { makeScore } from './piano-score';
import { ORT_WASM_BYTES } from './stt-assets';
import { formatSpan } from './stt-audio';
import { secondsLeft } from './stt-progress';

type Phase = 'idle' | 'reading' | 'loading' | 'running';
type Ext = 'txt' | 'mid' | 'musicxml' | 'pdf';
type Link = Exclude<Ext, 'pdf'>;
interface Download { url: string; name: string }
/** What a person can change about a result: how its bars are drawn, and how it is played. */
export interface NotesSettings {
  /** "heard": the bars that were found in the recording of a piano. */
  time: TimeSignature | 'heard';
  /** Beats before the first whole bar: quarter notes in a melody, beats of the recording for a piano. */
  upbeat: number;
  fifths: number;
  dynamics: Dynamics;
  pedal: Pedal;
  /** Of a melody only: a piano has its tempo for this. */
  speed: number;
}
/** A finished search, with what belongs to it. A piano can take many minutes, so the last one of each kind stays until the next search of its kind or another file. */
interface Kept { found: FoundNotes; /** The part it is from, as it was asked for. */ start: number | null; end: number | null; /** Before rounding. */ bpm: number; settings: NotesSettings; /** Files already counted. */ sent: Set<Ext> }

/** Rows of the list on the page; the files have every note. */
const MAX_ROWS = 200;
/** Bars drawn on the page until someone asks for all. Drawing runs on the page itself, so a very long piece would freeze it for seconds. */
export const MAX_SHEET_BARS = 300;
/** How large the sheet is drawn. On a phone, upright or on its side, it starts smaller, so that more than one bar fits in a line. */
const ZOOMS = [0.5, 0.7, 0.85, 1, 1.25, 1.5, 2] as const;
const SMALL = '(max-width: 600px), (max-height: 499px)';
/** The bars that are repeated at first, counted from the one that is marked. */
const REPEATED = 4;
/** The start says little about the speed, so there is no estimate of the time before this. */
const MIN_ESTIMATE = 0.1;
/** The tempo in the MIDI file of a piano: it only says how time is counted. The recording keeps its own time. */
const PIANO_MIDI_BPM = 120;
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;
/** Pixels between two bar numbers over the picture of the notes. */
const BAR_NUMBER = 28;

/** What is known from the recording. Nobody measures how loud a melody was, and it has no pedal. */
function startSettings(found: FoundNotes): NotesSettings {
  return found.piano ? { time: 'heard', upbeat: 0, fifths: found.piano.score.key.fifths, dynamics: 'recorded', pedal: 'recorded', speed: 1 }
    : { time: '4/4', upbeat: 0, fifths: findKey(found.notes).fifths, dynamics: 'mf', pedal: 'off', speed: 1 };
}

@Component({
  selector: 'app-notes-panel',
  imports: [NgTemplateOutlet, FullscreenToggle, ResultArea, NotesBarRow, NotesSheet, NotesTransport],
  providers: [NotesToolService, NotesPlayback],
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
  protected readonly row = ROLL_ROW;
  protected readonly name = noteName;
  protected readonly length = noteLength;
  protected readonly kinds: readonly { id: NotesKind; name: string }[] = [{ id: 'melody', name: 'One voice' }, { id: 'piano', name: 'Piano (accurate)' }];
  protected readonly kind = signal<NotesKind>('melody');
  protected readonly firstSize = computed(() => this.size(ORT_WASM_BYTES + (this.kind() === 'piano' ? PIANO_BYTES : NOTES_MODEL.bytes)));
  protected readonly memory = computed(() => this.size(PIANO_MEMORY));
  protected readonly tightMemory = this.tool.tightMemory;

  /** null until it is known. */
  protected readonly saved = signal<boolean | null>(null);
  protected readonly phase = signal<Phase>('idle');
  protected readonly fraction = signal(0);
  protected readonly bytes = signal({ done: 0, total: 1 });
  protected readonly error = signal<string | null>(null);
  private readonly kept = new Map<NotesKind, Kept>();
  /** The search on the page: the kept one of the chosen kind. */
  private readonly shown = signal<Kept | null>(null);
  protected readonly result = computed(() => this.shown()?.found ?? null);
  /** The times were changed after this search. */
  protected readonly otherPart = computed(() => {
    const k = this.shown();
    const end = (s: number | null) => s ?? this.duration();
    return !!k && ((k.start ?? 0) !== (this.start() ?? 0) || end(k.end) !== end(this.end()));
  });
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
  protected readonly playback = inject(NotesPlayback);
  protected readonly position = this.playback.position;
  /** Both show the same notes, with one player. */
  protected readonly looks = [{ id: 'bars', name: 'Bars' }, { id: 'sheet', name: 'Sheet music' }] as const;
  protected readonly look = signal<'bars' | 'sheet'>('bars');
  /** The sheet is made when someone first looks at it, and then kept. */
  protected readonly sheetMade = signal(false);
  private readonly zoomAt = signal<number>(ZOOMS.indexOf(inject(DOCUMENT).defaultView?.matchMedia?.(SMALL).matches ? 0.7 : 1));
  protected readonly zoom = computed(() => ZOOMS[this.zoomAt()]);
  protected readonly zoomText = computed(() => this.zoom().toLocaleString(this.i18n.shown(), { style: 'percent' }));
  protected readonly maxBars = signal(MAX_SHEET_BARS);
  /** Counts the times that the person chose a place or started to play: the views go there. */
  protected readonly jump = signal(0);
  private readonly rollBox = viewChild<ElementRef<HTMLElement>>('rollBox');
  private readonly transport = viewChild(NotesTransport, { read: ElementRef<HTMLElement> });
  /** The player stays at the bottom of the window, so the sheet leaves room for it. */
  protected readonly playerHeight = signal(180);

  protected readonly busy = computed(() => this.phase() !== 'idle');
  protected readonly notes = computed(() => this.result()?.notes ?? []);
  protected readonly rows = computed(() => this.notes().slice(0, MAX_ROWS).map((n) => ({ ...n, at: noteTime(n.start + this.offset()) })));
  protected readonly roll = computed(() => { const r = this.result(); return r?.notes.length ? rollOf(r.notes, r.seconds, r.offset) : null; });
  protected readonly settings = signal<NotesSettings | null>(null);
  private readonly time = computed(() => this.settings()?.time ?? '4/4');
  private readonly upbeat = computed(() => this.settings()?.upbeat ?? 0);
  private readonly fifths = computed(() => this.settings()?.fifths ?? 0);
  /** The sheet music of a piano with the bars that were asked for. */
  private readonly barred = computed(() => {
    const p = this.piano();
    const time = this.time();
    return p && (time === 'heard' ? p.score : makeScore(this.notes() as PianoNote[], p.pedals, p.curves, { time, upbeat: this.upbeat() }));
  });
  private readonly score = computed(() => { const s = this.barred(); return s && { ...s, key: chosenKey(this.piano()!.score.key, this.fifths()) }; });
  private readonly notation = computed(() => { const time = this.time(); return { time: time === 'heard' ? '4/4' as const : time, upbeat: this.upbeat(), fifths: this.fifths() }; });
  /** Where the bars are. A piano has its own beats, which can be faster and slower; a melody only has the tempo. */
  protected readonly timeBars = computed(() => { const s = this.barred(); return s ? heardBars(s.bars, s.end) : steadyBars(this.notes(), this.bpm(), this.notation()); });
  protected readonly barLines = computed(() => {
    let numbered = -Infinity;
    return this.timeBars().map((b, i) => { const x = Math.max(0, rollX(b.start)); const label = x - numbered >= BAR_NUMBER ? String(i + 1) : ''; if (label) numbered = x; return { x, w: Math.max(0, rollX(b.end) - x), label }; });
  });
  private readonly noteStarts = computed(() => this.notes().map((n) => n.start));
  /** Where playing starts for each bar. */
  protected readonly places = computed(() => { const bars = this.timeBars(); const starts = this.noteStarts(); return bars.map((_, i) => placeOfBar(bars, i, starts)); });
  protected readonly offset = computed(() => this.result()?.offset ?? 0);
  /** With the pedal, a sound can last longer than its key. */
  protected readonly notesEnd = computed(() => [...this.notes(), ...this.sounds()].reduce((t, n) => Math.max(t, n.end), 0));
  /** The repeated bars as they were asked for. Another time signature can leave fewer bars than that. */
  private readonly asked = signal<BarRange | null>(null);
  protected readonly repeat = computed((): BarRange | null => { const r = this.asked(); const end = this.timeBars().length - 1; return r && end >= 0 ? { first: Math.min(r.first, end), last: Math.min(r.last, end) } : null; }, { equal: (a, b) => a?.first === b?.first && a?.last === b?.last });
  private lastRepeat: BarRange | null = null;
  protected readonly repeatLeft = signal(false);
  protected readonly repeatX = computed(() => { const r = this.repeat(); const lines = this.barLines(); if (!r) return null; const x = lines[r.first].x; return { x, w: lines[r.last].x + lines[r.last].w - x }; });
  private readonly loop = computed(() => { const r = this.repeat(); return r && loopOf(this.timeBars(), r, this.noteStarts()); }, { equal: (a, b) => a === b || (!!a && !!b && a.start === b.start && a.end === b.end && a.from === b.from && a.to === b.to) });
  protected readonly music = computed((): SheetMusic => {
    const { xml, bars } = this.sheet(this.maxBars());
    const score = this.score();
    return { xml, bars: Math.min(bars, this.maxBars()), of: this.result()!, written: score ? writtenPiano(score, this.notes()) : writtenMelody(placeMelody(this.notes(), this.bpm(), this.notation()), this.notes()) };
  });
  protected readonly playingBar = computed(() => {
    const p = this.position();
    if (p === null) return null;
    const bar = heardBar(this.timeBars(), p);
    const loop = this.loop();
    // The bar after the repeated ones can start early, but it is not played.
    return loop && p >= loop.from && p < loop.end ? Math.min(bar, this.repeat()!.last) : bar;
  });
  /** Notes that start from here on are not played while bars are repeated. */
  protected readonly until = computed(() => { const loop = this.loop(); const p = this.position(); return loop && p !== null && p < loop.end ? loop.to : Infinity; });
  // One value each, so that a setting that is not heard (the key, or the bars without their pedal) does not start the sound again.
  private readonly loudness = computed(() => this.settings()?.dynamics ?? 'mf');
  private readonly pedal = computed(() => this.settings()?.pedal ?? 'off');
  private readonly speed = computed(() => this.settings()?.speed ?? 1);
  private readonly sounds = computed(() => soundOf(this.notes(), { dynamics: this.loudness(), pedal: this.pedal(), pedals: this.piano()?.pedals ?? [], bars: this.pedal() === 'bars' ? this.timeBars() : [] }));
  protected readonly plan = computed((): Plan => { const p = this.piano(); return { notes: this.sounds(), rate: p ? this.exactBpm() / p.score.bpm : this.speed(), loop: this.loop() }; });
  protected readonly times = computed(() => (this.piano() ? (['heard', ...TIME_SIGNATURES] as const) : TIME_SIGNATURES).map((id) => ({ id, name: id === 'heard' ? this.i18n.t('As in the recording') : id })));
  /** An upbeat can be moved only when the bars are not those of the recording. */
  /** Whether the chosen time signature counts in eighths, like 6/8. */
  protected readonly compound = computed(() => { const time = this.time(); return time !== 'heard' && metreOf(time).compound; });
  /** The ids are quarter notes of a melody or beats of a piano. The names count what the time signature counts: in 6/8, eighths. */
  protected readonly upbeats = computed(() => {
    const time = this.time();
    if (time === 'heard') return [];
    const m = metreOf(time);
    const step = this.piano() ? 1 : 0.5;
    const named = !m.compound ? step : this.piano() ? 3 : 1;
    return Array.from({ length: (this.piano() ? m.beats : m.sixteenths / 4) / step }, (_, i) => ({ id: i * step, name: (i * named).toLocaleString(this.i18n.shown()) }));
  });
  protected readonly keys = KEY_CHOICES.map((id) => ({ id, name: keyLabel(id) }));
  protected readonly dynamics = computed(() => [...(this.piano() ? [{ id: 'recorded' as const, name: 'As in the recording' }] : []), { id: 'p' as const, name: 'Soft (p)' }, { id: 'mp' as const, name: 'Rather soft (mp)' }, { id: 'mf' as const, name: 'Rather loud (mf)' }, { id: 'f' as const, name: 'Loud (f)' }]);
  protected readonly pedals = computed(() => [...(this.piano() ? [{ id: 'recorded' as const, name: 'As in the recording' }] : []), { id: 'bars' as const, name: 'Down in every bar' }, { id: 'off' as const, name: 'No pedal' }]);
  protected readonly speeds = computed(() => SPEEDS.map((id) => ({ id, name: id.toLocaleString(this.i18n.shown(), { style: 'percent' }) })));
  protected readonly soundSize = computed(() => this.size(SAMPLES_FILE.bytes));
  protected readonly soundPct = computed(() => Math.round((this.playback.bytes() / SAMPLES_FILE.bytes) * 100));

  protected readonly playX = computed(() => { const p = this.position(); return p === null ? null : rollX(p); });
  protected readonly pct = computed(() => Math.round((this.phase() === 'loading' ? this.bytes().done / this.bytes().total : this.fraction()) * 100));
  protected readonly loadText = computed(() => this.i18n.t('{done} of {all}', { done: this.size(this.bytes().done), all: this.size(this.bytes().total) }));
  protected readonly left = computed(() => { const s = this.kind() === 'piano' && this.fraction() >= MIN_ESTIMATE ? secondsLeft(this.fraction(), this.elapsed()) : null; return s ? formatSpan(s) : ''; });
  protected readonly piano = computed(() => this.result()?.piano ?? null);
  protected readonly stage = computed(() => ({ idle: '', reading: 'Reading the sound…', loading: 'Getting the engine that finds notes…', running: 'Finding notes…' })[this.phase()]);
  protected readonly summary = computed(() => {
    const notes = this.notes();
    if (!notes.length) return '';
    const { low, high } = range(notes);
    return this.i18n.t('Notes: {count}, from {low} to {high}', { count: notes.length, low: noteName(low), high: noteName(high) });
  });

  private abort?: AbortController;

  constructor() {
    void this.checkSaved();
    effect(() => this.busyChange.emit(this.busy()));
    // Another file makes the old results useless. Another part only makes them older: they stay, with a note, until the next search.
    effect(() => { this.file(); untracked(() => { if (!this.busy()) { this.forget('melody'); this.forget('piano'); this.show(null); } }); });
    effect(() => { this.start(); this.end(); untracked(() => { if (!this.busy()) this.error.set(null); }); });
    effect(() => this.follow(this.position()));
    // A new tempo, pedal or loudness is heard at once.
    effect(() => { const plan = this.plan(); untracked(() => this.playback.change(plan)); });
    // The progress of the piano sound goes away, and with it the focus of someone who is in it.
    effect(() => {
      const state = this.playback.sound();
      if (state === 'loading' || !this.doc.activeElement?.closest('.sound')) return;
      this.focusIfLost(state === 'ready' ? 'np-play' : 'np-get-sound');
    });
    effect((onCleanup) => {
      const player: HTMLElement | undefined = this.transport()?.nativeElement;
      if (!player || typeof ResizeObserver === 'undefined') return;
      const watch = new ResizeObserver(() => this.playerHeight.set(player.offsetHeight));
      watch.observe(player);
      onCleanup(() => watch.disconnect());
    });
    inject(DestroyRef).onDestroy(() => { this.abort?.abort(); this.tool.release(); this.playback.dispose(); this.kept.clear(); this.show(null); });
  }

  private size(bytes: number): string { return formatBytes(bytes, this.i18n.shown()); }

  private async checkSaved() {
    const kind = this.kind();
    const saved = await this.tool.saved(kind);
    if (kind === this.kind()) this.saved.set(saved);
  }

  protected setKind(kind: NotesKind) {
    if (this.busy() || kind === this.kind()) return;
    this.kind.set(kind);
    this.saved.set(null);
    this.show(this.kept.get(kind) ?? null);
    void this.checkSaved();
  }

  /** For the page: the recording starts to play. */
  pausePlaying(): void { this.playback.pause(); }

  protected cancel() { this.abort?.abort(); }

  protected async run() {
    if (this.busy() || this.blocked()) return;
    this.view.start();
    const ctrl = (this.abort = new AbortController());
    const kind = this.kind();
    const [start, end] = [this.start(), this.end()];
    this.forget(kind);
    this.show(null);
    this.fraction.set(0);
    this.bytes.set({ done: 0, total: 1 });
    this.phase.set('reading');
    setTimeout(() => this.doc.getElementById('np-progress')?.focus());
    const file = this.file();
    let started = 0;
    this.elapsed.set(0);
    try {
      const found = await this.tool.find({ file, start, end, duration: this.duration() }, {
        signal: ctrl.signal,
        onStage: (s) => { this.phase.set(s); started = Date.now(); },
        onBytes: (done, total) => this.bytes.set({ done, total }),
        onProgress: (f) => { this.fraction.set(f); this.elapsed.set(Date.now() - started); },
      }, kind);
      if (!found.notes.length) this.error.set(kind === 'piano' ? 'No clear notes found. Try a recording of a piano with less noise.' : 'No clear notes found. Try a recording with one voice or instrument and less noise.');
      else {
        const kept: Kept = { found, start, end, bpm: found.piano?.score.bpm ?? guessTempo(found.notes), settings: startSettings(found), sent: new Set() };
        this.kept.set(kind, kept);
        this.show(kept);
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

  /** Being offline explains a failed download only (of the program too), not a file that cannot be read or a lack of memory. */
  private async explain(e: unknown): Promise<string> {
    const download = e instanceof ToolError && (e.kind === 'interrupted' || e.kind === 'load_failed');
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
    this.repeatLeft.set(false);
    if (this.playback.playing()) { this.playback.pause(); return; }
    this.jumped();
    this.playStart.emit();
    void this.playback.play(this.plan());
  }

  protected playBar(i: number) {
    this.leaveRepeat(i);
    this.jumped();
    this.playStart.emit();
    void this.playback.play(this.plan(), this.places()[i]);
  }

  protected seekBar(i: number) {
    this.leaveRepeat(i);
    this.jumped();
    this.playback.seek(this.plan(), this.places()[i]);
  }

  /** The bar before or after. Within repeated bars it goes round. */
  protected step(by: -1 | 1) {
    const from = this.playingBar() ?? 0;
    const r = this.repeat();
    if (r) { this.seekBar(by > 0 ? (from >= r.last || from < r.first ? r.first : from + 1) : from <= r.first || from > r.last ? r.last : from - 1); return; }
    // A bar with no room of its own cannot be stood on, so it is passed over.
    let to = from + by;
    while (to > 0 && to < this.places().length - 1 && heardBar(this.timeBars(), this.places()[to]) === from) to += by;
    this.seekBar(Math.max(0, Math.min(this.places().length - 1, to)));
  }

  private jumped() { this.jump.update((n) => n + 1); }

  protected toggleRepeat() {
    this.repeatLeft.set(false);
    if (this.asked()) { this.asked.set(null); return; }
    const at = this.playingBar();
    const old = this.lastRepeat;
    const count = this.timeBars().length;
    const same = old && old.last < count && (at === null || (at >= old.first && at <= old.last));
    this.setRepeat(same ? old : { first: at ?? 0, last: Math.min(count - 1, (at ?? 0) + REPEATED - 1) });
    if (at === null) this.seekBar(this.repeat()!.first);
  }

  /** The other end moves along when the two would cross. */
  protected changeRepeat({ end, bar }: { end: keyof BarRange; bar: number }) {
    const r = this.repeat();
    if (!r) return;
    this.setRepeat(end === 'first' ? { first: bar, last: Math.max(bar, r.last) } : { first: Math.min(bar, r.first), last: bar });
    const at = this.playingBar() ?? 0;
    const now = this.repeat()!;
    if (at < now.first || at > now.last) this.seekBar(now.first);
  }
  private setRepeat(r: BarRange) { this.lastRepeat = r; this.asked.set(r); }

  /** Someone who goes to another bar wants to hear that one, not to be taken back. */
  private leaveRepeat(i: number) {
    const r = this.repeat();
    this.repeatLeft.set(!!r && (i < r.first || i > r.last));
    if (this.repeatLeft()) this.asked.set(null);
  }

  /** The button goes away, and with it the focus. */
  protected getSound() {
    void this.playback.load();
    setTimeout(() => this.doc.getElementById('np-sound')?.focus());
  }

  /** A setting from its list. The lists have ids of one type each, so the place in the list is all that is needed. */
  protected choose<K extends keyof NotesSettings>(key: K, list: readonly { id: NotesSettings[K] }[], ev: Event) {
    const kept = this.shown();
    if (!kept) return;
    const settings = { ...kept.settings, [key]: list[(ev.target as HTMLSelectElement).selectedIndex].id };
    if (key === 'time') settings.upbeat = 0;
    this.settings.set((kept.settings = settings));
    if (key === 'time' || key === 'upbeat' || key === 'fifths') this.makeDownloads();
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
    const kept = this.shown();
    if (kept) kept.bpm = exact;
    // The bars of a piano come from the recording, so the tempo changes only how fast it is played.
    if (this.bpm() !== before && !this.piano()) this.makeDownloads();
  }

  protected setLook(look: 'bars' | 'sheet') {
    this.look.set(look);
    if (look === 'sheet') this.sheetMade.set(true);
    this.jumped();
  }
  protected canZoom(by: number): boolean { return ZOOMS[this.zoomAt() + by] !== undefined; }
  protected zoomBy(by: number) { if (this.canZoom(by)) this.zoomAt.update((i) => i + by); }
  /** The button goes away, and with it the focus. */
  protected showAllBars() {
    this.maxBars.set(Infinity);
    this.doc.getElementById('np-staff')?.focus({ preventScroll: true });
  }

  private sheet(maxBars?: number): { xml: string; bars: number } {
    const score = this.score();
    return score ? { xml: toPianoXml(score, maxBars), bars: score.bars.length } : toMusicXml(this.notes(), this.bpm(), this.notation(), maxBars);
  }

  /** The PDF is made when someone asks for it: it draws every bar once more, on paper. */
  protected async savePdf() {
    const kept = this.shown();
    if (!kept?.found.piano || this.pdfState() === 'making') return;
    // Still wanted after a look at the other kind, but not after another file or search.
    const wanted = () => this.kept.get('piano') === kept;
    this.pdfState.set('making');
    try {
      const { xml } = this.sheet();
      // The page shows the status before the drawing keeps it busy.
      await new Promise((r) => setTimeout(r, 30));
      const pdf = await this.makePdf(this.doc, async (host) => { const osmd = await this.makeStaff(host, 'A4'); await osmd.load(xml); osmd.render(); }, this.i18n.t('Draft made from a recording with Morph'), notesTitle(this.file().name));
      if (!wanted()) return;
      const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
      const link = this.doc.createElement('a');
      link.href = url;
      link.download = notesFileName(this.file().name, 'pdf');
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      this.count(kept, 'pdf');
      this.pdfState.set('idle');
    } catch {
      if (wanted()) this.pdfState.set('failed');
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
      mid: mk(toMidi(r.notes, r.piano ? PIANO_MIDI_BPM : this.bpm(), r.piano?.pedals, this.midiMetre(), this.score()?.key ?? { fifths: this.fifths() }), 'audio/midi', 'mid'),
      musicxml: mk(this.sheet().xml, 'application/vnd.recordare.musicxml+xml', 'musicxml'),
      txt: mk(toList(r.notes, head, r.offset), 'text/plain;charset=utf-8', 'txt'),
    });
  }

  /** A MIDI file has one time signature here: the chosen one, or the one that most bars of the recording have. */
  private midiMetre() {
    const time = this.time();
    if (time !== 'heard') return metreOf(time);
    const bars = this.barred()!.bars;
    const compound = bars.filter((b) => b.compound).length * 2 > bars.length;
    const beats = usualMetre(bars.filter((b) => b.compound === compound).map((b) => ({ first: 0, count: b.divisions.length })));
    return { top: compound ? beats * 3 : beats, bottom: compound ? 8 : 4, compound };
  }

  /** Counts a kind of file once per result. The list was counted when the notes were found. */
  protected onDownload(ext: 'mid' | 'musicxml') { const kept = this.shown(); if (kept) this.count(kept, ext); }
  private count(kept: Kept, ext: 'mid' | 'musicxml' | 'pdf') {
    if (kept.sent.has(ext)) return;
    kept.sent.add(ext);
    this.tool.exported(this.file(), ext);
  }

  private revoke() {
    const d = this.downloads();
    if (d) for (const x of Object.values(d)) URL.revokeObjectURL(x.url);
    this.downloads.set(null);
  }

  private forget(kind: NotesKind) {
    this.kept.delete(kind);
    if (kind === 'piano') this.pdfState.set('idle');
  }

  /** Puts a search on the page, or nothing. The player, the files and the sheet of the one before go. */
  private show(kept: Kept | null) {
    this.playback.stop();
    this.revoke();
    this.asked.set(null);
    this.lastRepeat = null;
    this.repeatLeft.set(false);
    this.maxBars.set(MAX_SHEET_BARS);
    this.sheetMade.set(this.look() === 'sheet');
    if (this.pdfState() === 'failed') this.pdfState.set('idle');
    this.shown.set(kept);
    this.settings.set(kept?.settings ?? null);
    this.error.set(null);
    this.bpmBad.set(false);
    this.tempoSaid.set('');
    if (kept) { this.exactBpm.set(kept.bpm); this.makeDownloads(); void this.playback.check(); }
  }
}
