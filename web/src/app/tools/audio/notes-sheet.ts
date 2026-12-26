import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { BarRange } from './notes-bars';
import { Follow } from './notes-follow';
import { BarBox, SheetNote, WrittenNote, barAtPoint, indexSheet, soundingAt } from './notes-sheet-index';
import { STAFF, Staff } from './notes-staff';

/** What is drawn: the MusicXML, with when each of its notes sounds. `of` is the result that it is from. */
export interface SheetMusic { xml: string; written: readonly WrittenNote[]; of: object }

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
    <p class="state" role="status">@if (state() === 'drawing') { {{ i18n.t('Drawing the sheet music…') }} }</p>
    @if (state() === 'failed') { <p class="err" role="alert">{{ i18n.t('The sheet music could not be drawn. The bars and the files still work.') }}</p> }
    <div #box id="np-staff" class="box" [class.empty]="state() === 'failed'" tabindex="0" role="group" aria-describedby="np-staff-hint" [attr.aria-label]="i18n.t('Sheet music')"
      (scroll)="follow.scrolled(box.scrollTop)" (wheel)="follow.browse()" (touchmove)="follow.browse()">
      <div #page class="page" [class.stale]="drawnOf() !== music().of" aria-hidden="true" (click)="pick($event)">
        @for (b of again(); track $index) { <div class="again" [style.left.px]="b.x" [style.top.px]="b.y" [style.width.px]="b.width" [style.height.px]="b.height"></div> }
        @if (now(); as b) { <div class="now" [style.left.px]="b.x" [style.top.px]="b.y" [style.width.px]="b.width" [style.height.px]="b.height"></div> }
        <div #host class="host"></div>
      </div>
    </div>
    <p class="sr-only" id="np-staff-hint">{{ i18n.t('The table below has the same notes.') }}</p>`,
  styles: `
    :host { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
    :host([hidden]) { display: none; }
    .state { margin: 0; font-size: 13px; color: var(--text-2); }
    .state:empty { display: none; }
    .err { margin: 0; padding: 12px 16px; border-radius: 12px; background: var(--bad-bg); color: var(--bad-text); font-size: 14px; }
    .box { box-sizing: border-box; min-height: 200px; max-height: min(70vh, 560px); padding: 8px; overflow: auto; scrollbar-gutter: stable; border-radius: 12px; background: var(--surface); box-shadow: 0 0 0 1px var(--hairline); color: var(--text); }
    .box:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .box.empty { display: none; }
    :host-context(.morph-fs) { flex: 1 1 0; min-height: 200px; }
    :host-context(.morph-fs) .box { flex: 1 1 0; max-height: none; }
    @media (max-height: 500px) { :host-context(.morph-fs) { min-height: 150px; } :host-context(.morph-fs) .box { min-height: 0; } }
    .page { position: relative; cursor: pointer; }
    .stale { visibility: hidden; }
    .host { position: relative; }
    .now, .again { position: absolute; box-sizing: border-box; pointer-events: none; }
    .now { border-radius: 6px; background: var(--accent-bg); outline: 2px solid var(--link); }
    .again { border-bottom: 4px solid var(--link); }
    .host ::ng-deep .np-lit, .host ::ng-deep .np-lit * { fill: var(--link); stroke: var(--link); }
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
  /** Counts the times that the person chose a place or started to play: the sheet follows again. */
  readonly jump = input(0);
  /** A bar was clicked, from 0. */
  readonly chosen = output<number>();

  protected readonly state = signal<'idle' | 'drawing' | 'done' | 'failed'>('idle');
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');
  private readonly drawing = signal<{ bars: readonly (BarBox | undefined)[]; notes: readonly SheetNote[] } | null>(null);
  /** The result that the drawing is from: that of another one is not shown while the new one is made. */
  protected readonly drawnOf = signal<object | null>(null);
  protected readonly now = computed(() => { const i = this.current(); return i === null ? undefined : this.drawing()?.bars[i]; });
  protected readonly again = computed(() => { const r = this.repeat(); return r ? (this.drawing()?.bars.slice(r.first, r.last + 1) ?? []).filter((b) => !!b) : []; });

  protected readonly follow = new Follow();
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
      if (this.shown() && drawing) this.light(at === null ? [] : soundingAt(drawing.notes, at));
    });
    effect(() => {
      const bar = this.current();
      const jump = this.jump();
      if (!this.shown() || !this.drawing()) return;
      if (jump !== this.jumps) { this.jumps = jump; this.follow.again(); }
      if (this.follow.at(bar, (i) => this.inView(i)) && !this.roomFor(bar!)) this.scrollTo(bar!, true);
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
      const place = this.last && this.last.music.of !== music.of ? null : this.placeInView();
      this.lit.clear();
      staff.render(zoom);
      const { bars, notes } = staff.drawn();
      this.last = { music, zoom, width: this.width() };
      this.drawing.set({ bars, notes: indexSheet(music.written, notes) });
      this.drawnOf.set(music.of);
      this.state.set('done');
      if (place === null) this.jumpTo(0);
      else this.scrollTo(place, false);
    } catch {
      if (turn !== this.turn) return;
      this.last = { music, zoom, width: this.width() };
      this.drawing.set(null);
      this.state.set('failed');
    }
  }

  /** The bar to keep in view through a new drawing: the marked one, unless the person looks at others. */
  private placeInView(): number | null {
    const bars = this.drawing()?.bars;
    const current = this.current();
    if (!bars || (current !== null && this.inView(current))) return current;
    const top = this.box().nativeElement.scrollTop;
    const first = bars.findIndex((b) => b && b.y >= top - ABOVE);
    return first < 0 ? current : first;
  }

  private light(notes: readonly SheetNote[]): void {
    const on = new Set(notes);
    for (const [note, heads] of this.lit) if (!on.has(note)) { for (const h of heads) h.classList.remove(LIT); this.lit.delete(note); }
    for (const note of notes) if (!this.lit.has(note)) {
      const heads = note.parts.flatMap((p) => p.heads());
      this.lit.set(note, heads);
      for (const h of heads) h.classList.add(LIT);
    }
  }

  private inView(i: number): boolean { return this.fits(this.drawing()?.bars[i]); }
  private fits(b: BarBox | undefined): boolean {
    const box = this.box().nativeElement;
    // Of a bar that is higher than the box, the top is enough.
    return !!b && b.y >= box.scrollTop - ABOVE && b.y + Math.min(b.height, box.clientHeight - 2 * ABOVE) <= box.scrollTop + box.clientHeight;
  }

  /** The bar is in view, and the line after it too when the box has room for both: people read ahead. */
  private roomFor(i: number): boolean {
    const bars = this.drawing()?.bars ?? [];
    const bar = bars[i];
    if (!bar) return true;
    if (!this.fits(bar)) return false;
    const next = bars.find((b) => b && b.line === bar.line + 1);
    return !next || next.y + next.height - bar.y > this.box().nativeElement.clientHeight - 2 * ABOVE || this.fits(next);
  }

  private scrollTo(i: number, glide: boolean): void {
    const bar = this.drawing()?.bars[i];
    if (bar) this.jumpTo(bar.y - ABOVE, glide);
  }
  private jumpTo(y: number, glide = false): void {
    const box = this.box().nativeElement;
    const to = Math.max(0, Math.min(y, box.scrollHeight - box.clientHeight));
    const far = Math.abs(to - box.scrollTop) > 2 * box.clientHeight;
    const smooth = glide && !far && typeof box.scrollTo === 'function' && this.win.matchMedia?.('(prefers-reduced-motion: reduce)').matches === false;
    if (smooth) { this.follow.moved(to, true); box.scrollTo({ top: to, behavior: 'smooth' }); return; }
    box.scrollTop = to;
    this.follow.moved(box.scrollTop);
  }

  protected pick(ev: MouseEvent): void {
    const drawing = this.drawing();
    if (!drawing || this.state() !== 'done') return;
    const page = this.page().nativeElement.getBoundingClientRect();
    const bar = barAtPoint(drawing.bars, ev.clientX - page.left, ev.clientY - page.top);
    if (bar !== null) this.chosen.emit(bar);
  }
}
