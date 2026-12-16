import { DOCUMENT, NgStyle } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { BlackBox } from './pdf-reader';
import { PdfToolService } from './pdf-tool.service';
import { MIN_SIZE } from './sign-geometry';

export interface RedactRequest {
  /** 0-based page to its black boxes. */
  boxes: Map<number, BlackBox[]>;
}

interface Box extends BlackBox { page: number }

const PREVIEW_CSS_WIDTH = 720;
const MAX_BOXES = 300;
const STEP = 0.01;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * "Redact" mode: look at a page and draw black boxes over what must go. Saving burns the boxes into the pixels of those pages,
 * so the covered text is gone from the file. Pages without boxes are copied untouched.
 */
@Component({
  selector: 'app-redact-panel',
  imports: [NgStyle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './redact-panel.html',
  styleUrl: './redact-panel.scss',
})
export class RedactPanel {
  private readonly tool = inject(PdfToolService);
  private readonly doc = inject(DOCUMENT);
  protected readonly i18n = inject(I18n);

  readonly file = input.required<Blob>();
  readonly pageCount = input.required<number>();
  readonly busy = input(false);
  readonly apply = output<RedactRequest>();

  protected readonly page = signal(1);
  protected readonly boxes = signal<Box[]>([]);
  protected readonly selected = signal<number | null>(null);
  protected readonly view = signal<{ url: string; page: number; widthPt: number; heightPt: number } | null>(null);
  protected readonly loading = signal(false);
  protected readonly previewError = signal<string | null>(null);
  protected readonly note = signal('');
  protected readonly draft = signal<BlackBox | null>(null);
  protected readonly stage = viewChild<ElementRef<HTMLElement>>('stage');

  /** Boxes of the page whose picture is on screen (never those of a page that is still loading). */
  protected readonly here = computed(() => {
    const shown = this.view()?.page;
    return shown === undefined || this.loading() ? [] : this.boxes().map((b, i) => ({ b, i })).filter((x) => x.b.page === shown - 1);
  });
  /** Drawing is only possible on a page that is shown. */
  protected readonly ready = computed(() => !!this.view() && !this.loading() && !this.previewError() && this.view()!.page === this.page());
  protected readonly pagesWithBoxes = computed(() => new Set(this.boxes().map((b) => b.page)).size);
  protected readonly canApply = computed(() => this.boxes().length > 0 && !this.busy());

  private seq = 0;
  private ctrl: AbortController | null = null;
  private drag: { index: number; mode: 'move' | 'size'; sx: number; sy: number; start: Box } | null = null;
  private draw: { sx: number; sy: number } | null = null;

  constructor() {
    effect(() => void this.load(this.file(), this.page()));
    inject(DestroyRef).onDestroy(() => { this.ctrl?.abort(); const u = this.view()?.url; if (u) URL.revokeObjectURL(u); });
  }

  private async load(file: Blob, n: number): Promise<void> {
    const mine = ++this.seq;
    this.ctrl?.abort();
    const ctrl = (this.ctrl = new AbortController());
    this.loading.set(true);
    this.previewError.set(null);
    this.selected.set(null);
    try {
      const width = Math.round(PREVIEW_CSS_WIDTH * Math.min(2, this.doc.defaultView?.devicePixelRatio ?? 1));
      const r = await this.tool.pagePreview(file, n, width, ctrl.signal);
      if (mine !== this.seq) return;
      const old = this.view()?.url;
      this.view.set({ url: URL.createObjectURL(r.blob), page: n, widthPt: r.widthPt, heightPt: r.heightPt });
      if (old) URL.revokeObjectURL(old);
    } catch (e) {
      if (mine === this.seq) this.previewError.set(this.i18n.t(e instanceof Error ? e.message : 'Could not read this PDF.'));
    } finally {
      if (mine === this.seq) this.loading.set(false);
    }
  }

  protected go(delta: number): void { this.setPage(this.page() + delta); }
  protected goTo(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const n = Math.round(Number(input.value));
    this.setPage(Number.isFinite(n) ? n : this.page());
    input.value = String(this.page());
  }
  private setPage(n: number): void {
    const to = clamp(n, 1, this.pageCount());
    if (to !== this.page()) { this.page.set(to); this.selected.set(null); }
  }

  protected style(r: BlackBox): Record<string, string> {
    return { left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` };
  }

  private fit(r: BlackBox): BlackBox {
    const w = clamp(r.w, MIN_SIZE / 2, 1);
    const h = clamp(r.h, MIN_SIZE / 2, 1);
    return { x: clamp(r.x, 0, 1 - w), y: clamp(r.y, 0, 1 - h), w, h };
  }

  protected addCentered(): void {
    if (this.boxes().length >= MAX_BOXES || !this.ready()) return;
    this.boxes.update((l) => [...l, { page: this.page() - 1, ...this.fit({ x: 0.3, y: 0.4, w: 0.4, h: 0.05 }) }]);
    this.selected.set(this.boxes().length - 1);
    this.note.set(this.i18n.t('Black box added. Arrow keys move it, Ctrl with arrow keys resize it.'));
    setTimeout(() => this.doc.querySelector<HTMLElement>('.bx.sel')?.focus());
  }

  protected remove(i: number): void {
    this.boxes.update((l) => l.filter((_, k) => k !== i));
    this.selected.set(null);
    this.note.set(this.i18n.t('Black box removed.'));
    setTimeout(() => this.doc.querySelector<HTMLElement>('.add-btn')?.focus());
  }

  protected clearPage(): void {
    this.boxes.update((l) => l.filter((b) => b.page !== this.page() - 1));
    this.selected.set(null);
    this.note.set(this.i18n.t('Black boxes on this page removed.'));
  }

  // Pointer: draw a new box on the page, move or resize an existing one -------------------------------------------------

  private frac(ev: PointerEvent): { x: number; y: number } | null {
    const r = this.stage()?.nativeElement.getBoundingClientRect();
    if (!r || r.width === 0 || r.height === 0) return null;
    return { x: clamp((ev.clientX - r.left) / r.width, 0, 1), y: clamp((ev.clientY - r.top) / r.height, 0, 1) };
  }

  protected stageDown(ev: PointerEvent): void {
    if (ev.target !== ev.currentTarget && !(ev.target as HTMLElement).classList.contains('page')) return;
    const p = this.frac(ev);
    if (!p || this.boxes().length >= MAX_BOXES || !this.ready()) return;
    ev.preventDefault();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    this.draw = { sx: p.x, sy: p.y };
    this.selected.set(null);
    this.draft.set({ x: p.x, y: p.y, w: 0, h: 0 });
  }

  protected boxDown(ev: PointerEvent, index: number, mode: 'move' | 'size'): void {
    ev.preventDefault();
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    this.selected.set(index);
    this.drag = { index, mode, sx: ev.clientX, sy: ev.clientY, start: { ...this.boxes()[index] } };
  }

  protected pointerMove(ev: PointerEvent): void {
    const p = this.frac(ev);
    if (this.draw && p) {
      this.draft.set({ x: Math.min(this.draw.sx, p.x), y: Math.min(this.draw.sy, p.y), w: Math.abs(p.x - this.draw.sx), h: Math.abs(p.y - this.draw.sy) });
      return;
    }
    const d = this.drag;
    const box = this.stage()?.nativeElement.getBoundingClientRect();
    if (!d || !box || box.width === 0 || box.height === 0) return;
    const dx = (ev.clientX - d.sx) / box.width;
    const dy = (ev.clientY - d.sy) / box.height;
    this.set(d.index, d.mode === 'move' ? { ...d.start, x: d.start.x + dx, y: d.start.y + dy } : { ...d.start, w: d.start.w + dx, h: d.start.h + dy });
  }

  protected pointerUp(): void {
    const dr = this.draft();
    if (this.draw && dr && dr.w > 0.008 && dr.h > 0.004) {
      this.boxes.update((l) => [...l, { page: this.page() - 1, ...this.fit(dr) }]);
      this.selected.set(this.boxes().length - 1);
      this.note.set(this.i18n.t('Black box added. Arrow keys move it, Ctrl with arrow keys resize it.'));
    }
    this.draw = null;
    this.draft.set(null);
    this.drag = null;
  }

  private set(index: number, r: BlackBox): void {
    const f = this.fit(r);
    this.boxes.update((l) => l.map((b, i) => (i === index ? { page: b.page, ...f } : b)));
  }

  /** Arrow keys move (Shift: ten times as far), Ctrl or Cmd with arrows resize, Delete removes. */
  protected onKey(ev: KeyboardEvent, index: number): void {
    const b = this.boxes()[index];
    if (!b) return;
    const step = ev.shiftKey ? STEP * 10 : STEP;
    const resize = ev.ctrlKey || ev.metaKey;
    const by = (dx: number, dy: number) => {
      ev.preventDefault();
      this.set(index, resize ? { ...b, w: b.w + dx, h: b.h + dy } : { ...b, x: b.x + dx, y: b.y + dy });
    };
    switch (ev.key) {
      case 'ArrowLeft': return by(-step, 0);
      case 'ArrowRight': return by(step, 0);
      case 'ArrowUp': return by(0, -step);
      case 'ArrowDown': return by(0, step);
      case 'Delete': ev.preventDefault(); return this.remove(index);
    }
  }

  protected save(): void {
    if (!this.canApply()) return;
    const map = new Map<number, BlackBox[]>();
    for (const { page, x, y, w, h } of this.boxes()) map.set(page, [...(map.get(page) ?? []), { x, y, w, h }]);
    this.apply.emit({ boxes: map });
  }
}
