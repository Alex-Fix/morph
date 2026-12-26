import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { BarRange } from './notes-bars';

/** "1:05", as over the picture of the notes. */
export const clock = (seconds: number): string => { const s = Math.max(0, Math.floor(seconds + 1e-6)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** The player under both views of the notes: play and pause, bar by bar, a slider, and the bars that are repeated. */
@Component({
  selector: 'app-notes-transport',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="player" role="group" [attr.aria-label]="i18n.t('Player')">
      <span class="time">{{ time(place()) }} / {{ time(length()) }}</span>
      <div class="keys">
        <button type="button" class="step" [attr.aria-label]="i18n.t('Previous bar')" [title]="i18n.t('Previous bar')" (click)="step.emit(-1)">
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M4 4v12M16 4.5v11L7 10z" /></svg></button>
        <button type="button" id="np-play" class="play" (click)="toggle.emit()">
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">@if (playing()) { <path d="M6.5 4v12M13.5 4v12" stroke-width="3.5" /> } @else { <path d="M6 4v12l10-6z" /> }</svg>
          {{ playing() ? i18n.t('Pause') : i18n.t('Play') }}</button>
        <button type="button" class="step" [attr.aria-label]="i18n.t('Next bar')" [title]="i18n.t('Next bar')" [attr.aria-disabled]="atEnd() ? true : null" (click)="atEnd() || step.emit(1)">
          <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M16 4v12M4 4.5v11l9-5.5z" /></svg></button>
      </div>
      <span class="bar">{{ i18n.t('Bar {n} of {all}', { n: bar() + 1, all: count() }) }}</span>
      <input #slider type="range" id="np-place" min="0" [max]="count() - 1" step="1" [value]="bar()" [attr.aria-label]="i18n.t('Place in the music')"
        [attr.aria-valuetext]="i18n.t('Bar {n} of {all}', { n: bar() + 1, all: count() }) + ', ' + time(place())" (input)="dragged.set(+slider.value)" (change)="drop(slider)" (pointerup)="letGo()" (pointercancel)="letGo()" (blur)="letGo()" />
      <div class="again" [class.on]="!!repeat()">
        <button type="button" id="np-repeat" class="loop" [title]="i18n.t('Repeat bars')" [attr.aria-pressed]="!!repeat()" (click)="repeatToggle.emit()">
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path class="line" d="M3.5 9V8a3 3 0 0 1 3-3H16M13.5 2.5 16 5l-2.5 2.5M16.5 11v1a3 3 0 0 1-3 3H4M6.5 17.500 4 15l2.500-2.500" /></svg>
          <span class="word">{{ i18n.t('Repeat bars') }}</span></button>
        @if (repeat(); as r) {
          <div class="range"><label><span class="name">{{ i18n.t('First bar') }}</span>
            <select id="np-first" (change)="range('first', $event)">@for (n of numbers(); track n) { <option [selected]="n - 1 === r.first">{{ n }}</option> }</select></label>
          <label><span class="name">{{ i18n.t('Last bar') }}</span>
            <select id="np-last" (change)="range('last', $event)">@for (n of numbers(); track n) { <option [selected]="n - 1 === r.last">{{ n }}</option> }</select></label></div>
        }
      </div>
      <span class="off" role="status">@if (left()) { {{ i18n.t('Repeating is off: you chose a bar outside the repeated bars.') }} }</span>
    </div>`,
  styles: `
    :host { display: block; min-width: 0; container-type: inline-size; }
    .player { display: grid; grid-template: 'time keys slider bar' 'again again again again' 'off off off off' / auto auto 1fr auto; gap: 4px 12px; align-items: center; padding: 8px 14px; border-radius: 12px; background: var(--surface); box-shadow: 0 0 0 1px var(--hairline-2), 0 2px 12px rgba(0, 0, 0, 0.12); font: 14px var(--font); font-variant-numeric: tabular-nums; color: var(--text); }
    .time { grid-area: time; white-space: nowrap; }
    .bar { grid-area: bar; text-align: end; white-space: nowrap; }
    .keys { grid-area: keys; display: flex; gap: 8px; align-items: center; }
    button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 44px; min-width: 44px; padding: 0 12px; border: 1px solid var(--control-border); border-radius: 10px; background: var(--surface); color: var(--text); font: 14px var(--font); cursor: pointer; }
    .step { padding: 0; border-color: transparent; background: transparent; }
    @media (hover: hover) { .step:hover { background: var(--hover); } }
    .play { min-width: 112px; padding: 0 16px; border-color: var(--link); background: var(--link); color: var(--on-link); font-weight: 600; }
    button[aria-disabled] { opacity: 0.5; cursor: default; }
    button:focus-visible, select:focus-visible, input:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    svg { flex: none; fill: currentColor; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
    .line { fill: none; }
    input { grid-area: slider; width: 100%; height: 44px; margin: 0; accent-color: var(--link); cursor: pointer; }
    .again { grid-area: again; display: flex; gap: 8px 16px; align-items: center; }
    .loop[aria-pressed='true'] { background: var(--fill); box-shadow: inset 0 0 0 2px var(--focus); font-weight: 600; }
    .range { display: flex; gap: 8px 16px; min-width: 0; }
    label { display: inline-flex; align-items: center; gap: 8px; color: var(--text-2); }
    select { height: 44px; min-width: 76px; box-sizing: border-box; padding: 0 10px; border: 1px solid var(--control-border); border-radius: 10px; background: var(--surface); color: var(--text); font: 16px var(--font); }
    .off { grid-area: off; font-size: 13px; color: var(--text-2); }
    .off:empty { position: absolute; }
    @container (max-width: 699px) { .player { grid-template: 'time keys bar' 'slider slider slider' 'again again again' 'off off off' / 1fr auto 1fr; } }
    @container (max-width: 559px) {
      .player { grid-template: 'time bar' 'keys keys' 'slider slider' 'again again' 'off off' / 1fr auto; }
      .keys { justify-content: center; }
      .again.on { align-items: end; }
      .again.on .word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      .range { flex: 1; } .range label { flex: 1 1 0; min-width: 0; flex-direction: column; align-items: stretch; gap: 2px; font-size: 13px; }
    }
    /* A phone on its side: the height is for the music. The names of the controls stay for screen readers and as tips. */
    @media (max-height: 559px) {
      .word, .name { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
      .range { flex: none; gap: 6px; align-items: center; } .range label + label::before { content: '–'; }
      .range label { position: relative; flex: none; flex-direction: row; align-items: center; gap: 6px; }
      @container (min-width: 700px) { .player { grid-template: 'time keys again slider bar' 'off off off off off' / auto auto auto 1fr auto; } }
      @container (min-width: 480px) and (max-width: 699px) { .player { grid-template: 'time keys bar' 'again slider slider' 'off off off' / auto 1fr auto; } .keys { justify-content: center; } }
      @container (max-width: 479px) { .player { grid-template: 'time bar' 'keys keys' 'again slider' 'off off' / auto 1fr; } }
    }
    @media (forced-colors: active) {   .loop[aria-pressed='true'] { outline: 2px solid Highlight; outline-offset: -2px; } }`,
})
export class NotesTransport {
  protected readonly i18n = inject(I18n);
  /** Where each bar starts, in seconds in the notes. */
  readonly starts = input.required<readonly number[]>();
  /** Where the notes end. */
  readonly length = input.required<number>();
  /** Where the analysed part starts in the recording. */
  readonly offset = input(0);
  /** null at the start. */
  readonly position = input<number | null>(null);
  readonly current = input<number | null>(null);
  readonly playing = input(false);
  readonly repeat = input<BarRange | null>(null);
  /** Repeating ended because the person went to another bar. */
  readonly left = input(false);
  readonly toggle = output<void>();
  readonly step = output<-1 | 1>();
  /** The person moved the slider to a bar, from 0. */
  readonly seek = output<number>();
  readonly repeatToggle = output<void>();
  readonly repeatChange = output<{ end: keyof BarRange; bar: number }>();

  protected readonly count = computed(() => this.starts().length);
  protected readonly numbers = computed(() => Array.from({ length: this.count() }, (_, i) => i + 1));
  /** While a finger holds the slider, it stays there and the music goes on. */
  protected readonly dragged = signal<number | null>(null);
  protected readonly bar = computed(() => this.dragged() ?? this.current() ?? 0);
  protected readonly place = computed(() => { const d = this.dragged(); return (d === null ? this.position() : this.starts()[d]) ?? this.starts()[0] ?? 0; });
  protected readonly atEnd = computed(() => !this.repeat() && this.bar() >= this.count() - 1);

  protected time(seconds: number): string { return clock(seconds + this.offset()); }

  /** Let go where it was before, a slider says nothing; when it did move, `change` has its turn first. */
  protected letGo() { setTimeout(() => this.dragged.set(null)); }

  protected drop(slider: HTMLInputElement) {
    const to = +slider.value;
    this.dragged.set(null);
    this.seek.emit(to);
  }

  protected range(end: keyof BarRange, ev: Event) { this.repeatChange.emit({ end, bar: (ev.target as HTMLSelectElement).selectedIndex }); }
}
