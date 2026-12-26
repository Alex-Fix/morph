import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { BarRange } from './notes-bars';
import { Follow } from './notes-follow';
import { BarBox, SheetNote, WrittenNote, barAtPoint, indexSheet, soundingAt } from './notes-sheet-index';
import { STAFF, Staff } from './notes-staff';

/** What is drawn: the MusicXML with its number of bars, and when each of its notes sounds. `of` is the result that it is from. */
export interface SheetMusic { xml: string; bars: number; written: readonly WrittenNote[]; of: object }

/** Changes come one after another while someone types a tempo or turns a phone. */
const REDRAW_MS = 300;
/** Long enough to show that it is drawing, which keeps the page busy. */
const START_MS = 30;
/** Pixels over the line of music that is scrolled to: the bar numbers stand there. */
const ABOVE = 8;
const LIT = 'np-lit';

/** Sheet music on the page. It marks the bar and the notes at a place of the recording, scrolls along, and says which bar was clicked. */
@Component({
  selector: 'app-notes-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state() === 'failed') { <p class="err" role="alert">{{ i18n.t('The sheet music could not be drawn. The bars and the files still work.') }}</p> }
    <div class="frame">
      <p class="state" [class.on]="state() === 'drawing'" role="status">@if (state() === 'drawing') { {{ i18n.t('Drawing the sheet music…') }} }</p>
      <div #box id="np-staff" class="box" [class.empty]="state() === 'failed'" tabindex="0" role="group" aria-describedby="np-staff-hint" [attr.aria-label]="i18n.t('Sheet music')"
        (scroll)="onScroll()" (wheel)="browse()" (touchmove)="browse()" (pointerdown)="onPointer($event)">
        <div #page class="page" [class.stale]="drawn()?.music?.of !== music().of" aria-hidden="true" (click)="pick($event)">
          @for (b of again(); track $index) { <div class="again" [style.left.px]="b.x" [style.top.px]="b.y" [style.width.px]="b.width" [style.height.px]="b.height"></div> }
          @if (now(); as b) { <div class="now" [style.left.px]="b.x" [style.top.px]="b.y" [style.width.px]="b.width" [style.height.px]="b.height"></div> }
          <div #host class="host"></div>
        </div>
      </div>
      @if (away()) { <button type="button" class="back" (click)="back()">{{ i18n.t('Show the playing bar') }}</button> }
    </div>
    <p class="sr-only" id="np-staff-hint">{{ i18n.t('The table below has the same notes.') }}</p>`,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    :host([hidden]) { display: none; }
    .frame { position: relative; display: flex; flex-direction: column; min-height: 0; }
    /* Over the sheet, which would move up and down with it. */
    .state { position: absolute; z-index: 1; top: 8px; left: 50%; translate: -50% 0; margin: 0; font-size: 13px; color: var(--text); white-space: nowrap; }
    .state.on, .back { padding: 6px 14px; border-radius: 22px; background: var(--surface); box-shadow: 0 0 0 1px var(--control-border), 0 2px 8px rgba(0, 0, 0, 0.25); }
    .back { position: absolute; z-index: 1; bottom: 12px; left: 50%; translate: -50% 0; height: 44px; max-width: calc(100% - 24px); border: 0; color: var(--link); font: 600 14px var(--font); cursor: pointer; }
    .back:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .err { margin: 0; padding: 12px 16px; border-radius: 12px; background: var(--bad-bg); color: var(--bad-text); font-size: 14px; }
    .box { box-sizing: border-box; --room: calc(100vh - var(--player, 180px) - var(--topbar-h, 64px) - 24px); min-height: 120px; max-height: clamp(120px, var(--room), 560px); scroll-margin-bottom: var(--player, 0); padding: 8px; overflow: auto; scrollbar-gutter: stable; border-radius: 12px; background: var(--surface); box-shadow: 0 0 0 1px var(--hairline); color: var(--text); }
    .box:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .box.empty { display: none; }
    :host-context(.morph-fs) { flex: 1 1 0; min-height: 200px; }
    :host-context(.morph-fs) .frame { flex: 1 1 0; }
    :host-context(.morph-fs) .box { flex: 1 1 0; min-height: 0; max-height: none; }
    @media (max-height: 500px) { :host-context(.morph-fs) { min-height: 150px; } }
    .page { position: relative; cursor: pointer; }
    .stale { visibility: hidden; }
    .host { position: relative; }
    .now, .again { position: absolute; box-sizing: border-box; pointer-events: none; }
    .now { border-radius: 6px; background: var(--accent-bg); outline: 2px solid var(--link); }
    .again { border-bottom: 4px solid var(--link); }
    /* Larger too: the color alone is hard to tell from the other notes in some themes. */
    .host ::ng-deep .np-lit, .host ::ng-deep .np-lit * { fill: var(--link); stroke: var(--link); stroke-width: 4px; stroke-linejoin: round; }
    .sr-only { position: absolute; width: 1px; height: 1px; margin: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    @media (forced-colors: active) { .now { outline-color: Highlight; } .again { border-color: Highlight; } .host ::ng-deep .np-lit, .host ::ng-deep .np-lit * { fill: Highlight; stroke: Highlight; } }`,
})
export class NotesSheet {
  protected readonly i18n = inject(I18n);
  private readonly makeStaff = inject(STAFF);
  private readonly win = inject(DOCUMENT).defaultView!;

  readonly music = input.required<SheetMusic>();
  /** 1 is 100%. */
  readonly zoom = input(1);
  /** False while another view covers it: it keeps its drawing, but does not work on it. */
  readonly shown = input(true);
  /** Seconds in the recording; null at the start. */
  readonly position = input<number | null>(null);
  /** The bar at that place, from 0. */
  readonly current = input<number | null>(null);
  readonly repeat = input<BarRange | null>(null);
  /** Notes that start from here on are not played now. */
  readonly until = input(Infinity);
  /** Counts the times that the person chose a place or started to play: the sheet follows again. */
  readonly jump = input(0);
  /** A bar was clicked, from 0. */
  readonly chosen = output<number>();

  protected readonly state = signal<'idle' | 'drawing' | 'done' | 'failed'>('idle');
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  /** What is on the page, and the music that it is a drawing of. */
  protected readonly drawn = signal<{ music: SheetMusic; bars: readonly (BarBox | undefined)[]; notes: readonly SheetNote[] } | null>(null);
  /** The bars and notes of the music count as drawn only when they are those of the drawing: other settings can give other bars. */
  private readonly drawing = computed(() => { const d = this.drawn(); return d?.music === this.music() ? d : null; });
  protected readonly now = computed(() => { const i = this.current(); return i === null ? undefined : this.drawing()?.bars[i]; });
  protected readonly again = computed(() => { const r = this.repeat(); return r ? (this.drawing()?.bars.slice(r.first, r.last + 1) ?? []).filter((b) => !!b) : []; });
  /** The person scrolled away from the marked bar, so the sheet does not follow it. */
  protected readonly away = signal(false);

  private readonly follow = new Follow();
  private jumps = 0;
  private staff?: Staff;
  private loaded: SheetMusic | null = null;
  private last: { music: SheetMusic; zoom: number; width: number } | null = null;
  private turn = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private readonly lit = new Map<SheetNote, readonly Element[]>();

  constructor() {
    effect(() => {
      const [music, zoom, shown] = [this.music(), this.zoom(), this.shown()];
      const last = this.last;
      if (!shown || (last?.music === music && last.zoom === zoom && Math.abs(last.width - this.width()) <= 4)) return;
      untracked(() => this.plan(last && last.music !== music ? REDRAW_MS : START_MS));
    });
    // The lines wrap to the width, so a turned phone or a resized window draws them again.
    effect((onCleanup) => {
      const host = this.host().nativeElement;
      if (typeof ResizeObserver === 'undefined') return;
      const watch = new ResizeObserver(() => { if (this.last && this.width() && Math.abs(this.width() - this.last.width) > 4) this.plan(REDRAW_MS); });
      watch.observe(host);
      onCleanup(() => watch.disconnect());
    });
    effect(() => {
      const drawing = this.drawing();
      const at = this.position();
      if (this.shown()) this.light(at === null || !drawing ? [] : soundingAt(drawing.notes, at, this.until()));
    });
    effect(() => {
      const bar = this.current();
      const jump = this.jump();
      if (!this.shown() || !this.drawing()) return;
      if (jump !== this.jumps) { this.jumps = jump; this.follow.again(); }
      if (this.follow.at(bar, (i) => this.inView(i)) && !this.roomFor(bar!)) this.scrollTo(bar!, true);
      this.look();
    });
    inject(DestroyRef).onDestroy(() => { this.turn++; clearTimeout(this.timer); });
  }

  private width(): number { return this.host().nativeElement.clientWidth; }

  private plan(delay: number): void {
    clearTimeout(this.timer);
    this.turn++; // an older drawing that still loads is not wanted
    this.state.set('drawing');
    this.timer = setTimeout(() => void this.draw(), delay);
  }

  private async draw(): Promise<void> {
    const turn = ++this.turn;
    const [music, zoom] = [this.music(), this.zoom()];
    try {
      const staff = this.staff ?? (await this.makeStaff(this.host().nativeElement));
      if (turn !== this.turn) return;
      this.staff = staff;
      if (this.loaded !== music) {
        this.loaded = null;
        await staff.load(music.xml);
        if (turn !== this.turn) return;
        this.loaded = music;
      }
      if (!this.shown()) { this.last = null; return; } // drawn when it is seen again: without a width there are no lines
      const place = this.placeInView(music);
      this.lit.clear();
      staff.render(zoom);
      const { bars, notes } = staff.drawn();
      this.last = { music, zoom, width: this.width() };
      this.drawn.set({ music, bars, notes: indexSheet(music.written, notes) });
      this.state.set('done');
      this.scrollTo(place, false);
      this.look();
    } catch {
      if (turn !== this.turn) return;
      this.last = { music, zoom, width: this.width() };
      this.drawn.set(null);
      this.state.set('failed');
    }
  }

  /** The bar to keep in view through a new drawing: the marked one, unless the person looks at others of the same result. */
  private placeInView(music: SheetMusic): number {
    const current = this.current() ?? 0;
    const old = this.drawn();
    if (old?.music.of !== music.of || (this.current() !== null && !this.follow.off)) return current;
    const top = this.box().nativeElement.scrollTop;
    const first = old.bars.findIndex((b) => b && b.y >= top);
    // Other settings can give more or fewer bars.
    return first < 0 ? current : old.music === music ? first : Math.round((first * music.bars) / old.music.bars);
  }

  private light(notes: readonly SheetNote[]): void {
    const on = new Set(notes);
    for (const [note, heads] of this.lit) if (!on.has(note)) { for (const h of heads) h.classList.remove(LIT); this.lit.delete(note); }
    for (const note of notes) if (!this.lit.has(note)) {
      const heads = note.parts.flatMap((p) => p.head() ?? []);
      this.lit.set(note, heads);
      for (const h of heads) h.classList.add(LIT);
    }
  }

  /** Where to scroll for a bar. Over the first line stands the tempo. */
  private topOf(b: BarBox): number { return b.line ? b.y - ABOVE : 0; }
  private inView(i: number): boolean { return this.fits(this.drawing()?.bars[i]); }
  private fits(b: BarBox | undefined): boolean {
    const box = this.box().nativeElement;
    // Of a line that is higher than the box, the top is enough.
    return !!b && b.y >= box.scrollTop && b.y + Math.min(b.height, box.clientHeight - ABOVE) <= box.scrollTop + box.clientHeight;
  }

  /** The bar is in view, and the line after it too when it is played next and the box has room for both: people read ahead. */
  private roomFor(i: number): boolean {
    const bars = this.drawing()?.bars ?? [];
    const bar = bars[i];
    if (!bar) return true;
    if (!this.fits(bar)) return false;
    const at = bars.findIndex((b) => b && b.line === bar.line + 1);
    const next = bars[at];
    if (!next || at > (this.repeat()?.last ?? Infinity)) return true;
    return next.y + next.height - this.topOf(bar) > this.box().nativeElement.clientHeight || this.fits(next);
  }

  private scrollTo(i: number, glide: boolean): void {
    const bar = this.drawing()?.bars[i];
    if (!bar) return;
    const box = this.box().nativeElement;
    const to = Math.max(0, Math.min(this.topOf(bar), box.scrollHeight - box.clientHeight));
    const far = Math.abs(to - box.scrollTop) > 2 * box.clientHeight;
    const smooth = glide && !far && typeof box.scrollTo === 'function' && this.win.matchMedia?.('(prefers-reduced-motion: reduce)').matches === false;
    if (smooth) { this.follow.moved(to, true); box.scrollTo({ top: to, behavior: 'smooth' }); return; }
    box.scrollTop = to;
    this.follow.moved(box.scrollTop);
  }

  private look(): void { const i = this.current(); this.away.set(this.follow.off && i !== null && !!this.drawing()?.bars[i] && !this.inView(i)); }
  protected browse(): void { this.follow.browse(); this.look(); }
  protected onScroll(): void { this.follow.scrolled(this.box().nativeElement.scrollTop); this.look(); }
  /** The scroll bar, which no wheel or finger event tells about. */
  protected onPointer(ev: PointerEvent): void {
    const box = this.box().nativeElement;
    if (ev.target === box && (ev.offsetX >= box.clientWidth || ev.offsetY >= box.clientHeight)) this.browse();
  }
  /** The button goes away, and with it the focus. */
  protected back(): void {
    this.follow.again();
    this.scrollTo(this.current() ?? 0, true);
    this.look();
    this.box().nativeElement.focus({ preventScroll: true });
  }

  protected pick(ev: MouseEvent): void {
    const drawing = this.drawing();
    if (!drawing || this.state() !== 'done') return;
    const page = this.page().nativeElement.getBoundingClientRect();
    const bar = barAtPoint(drawing.bars, ev.clientX - page.left, ev.clientY - page.top);
    if (bar !== null) this.chosen.emit(bar);
  }
}
