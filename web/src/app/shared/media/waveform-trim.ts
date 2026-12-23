import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterEveryRender, afterNextRender, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { Handle, Peaks, clampEnd, clampStart, displayGain, formatClock, keyTime, minGap, nearestHandle, roundTenth, timeToX, usesFineSteps, within, xToTime } from './waveform';

/** The picture of the sound with two draggable, keyboard-operable handles. */
@Component({
  selector: 'app-waveform-trim',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './waveform-trim.html',
  styleUrl: './waveform-trim.scss',
})
export class WaveformTrim {
  protected readonly i18n = inject(I18n);
  readonly peaks = input.required<Peaks>();
  readonly duration = input.required<number>();
  readonly start = input.required<number>();
  readonly end = input.required<number>();
  readonly playhead = input<number | null>(null);
  readonly disabled = input(false);
  /** Name of the whole control for screen readers (an i18n key). */
  readonly label = input('Waveform');
  readonly startChange = output<number>();
  readonly endChange = output<number>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private readonly wrap = viewChild.required<ElementRef<HTMLElement>>('wrap');
  private readonly width = signal(0);
  private readonly look = signal(0);
  /** Values sent but not yet shown, so quick key repeats do not start from an old value. */
  private pending: { start?: number; end?: number } = {};
  private drag: { handle: Handle; offset: number } | null = null;

  protected readonly gap = computed(() => minGap(this.duration()));
  protected readonly startPct = computed(() => this.pct(this.start()));
  protected readonly endPct = computed(() => this.pct(this.end()));
  protected readonly playPct = computed(() => this.pct(this.playhead() ?? 0));
  protected readonly startMax = computed(() => Math.max(0, this.end() - this.gap()));
  protected readonly endMin = computed(() => Math.min(this.duration(), this.start() + this.gap()));
  protected readonly startNow = computed(() => within(this.start(), 0, this.startMax()));
  protected readonly endNow = computed(() => within(this.end(), this.endMin(), this.duration()));
  protected readonly clock = formatClock;
  protected readonly tenth = roundTenth;

  constructor() {
    effect(() => this.draw());
    // Once the page has shown the values, the inputs are the truth again (also when the page kept the old ones).
    afterEveryRender(() => { this.pending = {}; });
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const wrap = this.wrap().nativeElement;
      const redraw = () => this.look.update((n) => n + 1);
      const ro = new ResizeObserver(() => {
        this.width.set(Math.round(wrap.clientWidth));
      });
      ro.observe(wrap);
      const mo = new MutationObserver(redraw);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
      const queries = [matchMedia('(prefers-color-scheme: dark)'), matchMedia('(forced-colors: active)')];
      for (const q of queries) q.addEventListener('change', redraw);
      this.width.set(Math.round(wrap.clientWidth));
      destroy.onDestroy(() => {
        ro.disconnect();
        mo.disconnect();
        for (const q of queries) q.removeEventListener('change', redraw);
      });
    });
  }

  private pct(t: number): number {
    const d = this.duration();
    return d > 0 ? Math.min(100, Math.max(0, (t / d) * 100)) : 0;
  }

  private draw() {
    const width = this.width();
    this.look();
    const start = this.start();
    const end = this.end();
    const duration = this.duration();
    const peaks = this.peaks();
    const el = this.canvas().nativeElement;
    const wrap = this.wrap().nativeElement;
    const height = wrap.clientHeight;
    if (width <= 0 || height <= 0) return;
    const dpr = window.devicePixelRatio || 1;
    el.width = Math.round(width * dpr);
    el.height = Math.round(height * dpr);
    const c = el.getContext('2d');
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(wrap);
    const color = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    c.fillStyle = color('--wf-bg', '#e3e3e8');
    c.fillRect(0, 0, width, height);
    const xs = timeToX(start, duration, width);
    const xe = timeToX(end, duration, width);
    const sel = color('--wf-sel', '#0066cc');
    c.globalAlpha = 0.14;
    c.fillStyle = sel;
    c.fillRect(xs, 0, Math.max(0, xe - xs), height);
    // Top and bottom lines mark the kept part even without colour.
    c.globalAlpha = 1;
    c.fillRect(xs, 0, Math.max(0, xe - xs), 2);
    c.fillRect(xs, height - 2, Math.max(0, xe - xs), 2);
    const dim = color('--wf-dim', '#5f5f64');
    const gain = displayGain(peaks);
    const mid = height / 2;
    const n = peaks.max.length;
    for (let x = 0; x < width; x++) {
      const b = Math.min(n - 1, Math.floor((x / width) * n));
      const top = mid - Math.min(1, peaks.max[b] * gain) * (mid - 4);
      const bottom = mid - Math.max(-1, peaks.min[b] * gain) * (mid - 4);
      const inside = x + 0.5 >= xs && x + 0.5 <= xe;
      c.fillStyle = inside ? sel : dim;
      c.fillRect(x, top, 1, Math.max(1, bottom - top));
    }
    c.globalAlpha = 1;
  }

  private timeAt(clientX: number, offset = 0): number {
    const rect = this.wrap().nativeElement.getBoundingClientRect();
    return xToTime(clientX - rect.left - offset, rect.width, this.duration());
  }

  private move(handle: Handle, t: number) {
    const rounded = roundTenth(t);
    if (handle === 'start') {
      const v = clampStart(rounded, this.start(), this.pending.end ?? this.end(), this.gap());
      if (v !== this.start()) { this.pending.start = v; this.startChange.emit(v); }
    } else {
      const v = clampEnd(rounded, this.end(), this.pending.start ?? this.start(), this.duration(), this.gap());
      if (v !== this.end()) { this.pending.end = v; this.endChange.emit(v); }
    }
  }

  protected down(handle: Handle, ev: PointerEvent) {
    if (this.disabled() || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    const target = ev.currentTarget as HTMLElement;
    const rect = this.wrap().nativeElement.getBoundingClientRect();
    const lineX = timeToX(handle === 'start' ? this.start() : this.end(), this.duration(), rect.width);
    this.drag = { handle, offset: ev.clientX - rect.left - lineX };
    target.setPointerCapture(ev.pointerId);
    target.focus();
    ev.preventDefault();
  }

  protected moveTo(handle: Handle, ev: PointerEvent) {
    if (this.drag?.handle !== handle) return;
    this.move(handle, this.timeAt(ev.clientX, this.drag.offset));
  }

  protected up() {
    this.drag = null;
  }

  protected waveClick(ev: MouseEvent) {
    if (this.disabled() || (ev.target as HTMLElement).closest('.h')) return;
    const t = roundTenth(this.timeAt(ev.clientX));
    const handle = nearestHandle(t, this.start(), this.end());
    this.move(handle, t);
    (this.wrap().nativeElement.querySelector(`.h.${handle}`) as HTMLElement | null)?.focus();
  }

  protected key(handle: Handle, ev: KeyboardEvent) {
    if (this.disabled() || ev.ctrlKey || ev.metaKey) return;
    const isStart = handle === 'start';
    const now = isStart ? (this.pending.start ?? this.start()) : (this.pending.end ?? this.end());
    const t = keyTime(ev.key, ev.shiftKey, now, isStart ? 0 : Math.min(this.duration(), (this.pending.start ?? this.start()) + this.gap()), isStart ? Math.max(0, (this.pending.end ?? this.end()) - this.gap()) : this.duration(), usesFineSteps(this.duration()) || ev.altKey);
    if (t === null) return;
    ev.preventDefault();
    this.move(handle, t);
  }
}
