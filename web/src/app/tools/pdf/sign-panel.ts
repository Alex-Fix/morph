import { DOCUMENT, NgStyle } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { PdfToolService } from './pdf-tool.service';
import { SignaturePad, SignaturePicture } from './signature-pad';
import { Placement, ShownRect, rectFor } from './sign-geometry';

export interface SignRequest {
  png: Uint8Array<ArrayBuffer>;
  placements: Placement[];
}

/** How wide (in CSS pixels) the page preview is drawn at most. */
const PREVIEW_CSS_WIDTH = 720;
const MAX_PLACEMENTS = 100;
const STEP = 0.01;

/**
 * "Sign" mode: make a signature, look at a page, place the signature on it (drag to move, corner to resize, arrow keys to nudge)
 * and apply it to as many pages as wanted. Applying hands the picture and the spots to the page, which saves the PDF.
 */
@Component({
  selector: 'app-sign-panel',
  imports: [SignaturePad, NgStyle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sign-panel.html',
  styleUrl: './sign-panel.scss',
})
export class SignPanel {
  private readonly tool = inject(PdfToolService);
  private readonly doc = inject(DOCUMENT);
  protected readonly i18n = inject(I18n);

  readonly file = input.required<Blob>();
  readonly pageCount = input.required<number>();
  readonly busy = input(false);
  readonly apply = output<SignRequest>();

  protected readonly signature = signal<SignaturePicture | null>(null);
  protected readonly page = signal(1);
  protected readonly placements = signal<Placement[]>([]);
  protected readonly selected = signal<number | null>(null);
  protected readonly view = signal<{ url: string; widthPt: number; heightPt: number } | null>(null);
  protected readonly loading = signal(false);
  protected readonly previewError = signal<string | null>(null);
  protected readonly note = signal('');
  protected readonly maxPlacements = MAX_PLACEMENTS;
  protected readonly stage = viewChild<ElementRef<HTMLElement>>('stage');

  /** The spots on the page being shown, with their position in the full list. */
  protected readonly here = computed(() => {
    const s = this.signature();
    if (!s) return [];
    return this.placements().map((p, i) => ({ p, i, r: rectFor(p, s.aspect, this.shownAspect()) })).filter((x) => x.p.page === this.page() - 1);
  });
  protected readonly shownAspect = computed(() => { const v = this.view(); return v ? v.widthPt / v.heightPt : 0.75; });
  protected readonly canApply = computed(() => !!this.signature() && this.placements().length > 0 && !this.busy());

  private seq = 0;
  private ctrl: AbortController | null = null;
  private drag: { index: number; mode: 'move' | 'size'; startX: number; startY: number; start: Placement } | null = null;

  constructor() {
    effect(() => {
      const n = this.page();
      const file = this.file();
      void this.load(file, n);
    });
    inject(DestroyRef).onDestroy(() => { this.ctrl?.abort(); const u = this.view()?.url; if (u) URL.revokeObjectURL(u); });
  }

  private async load(file: Blob, n: number): Promise<void> {
    const mine = ++this.seq;
    this.ctrl?.abort();
    const ctrl = (this.ctrl = new AbortController());
    this.loading.set(true);
    this.previewError.set(null);
    try {
      const width = Math.round(PREVIEW_CSS_WIDTH * Math.min(2, this.doc.defaultView?.devicePixelRatio ?? 1));
      const r = await this.tool.pagePreview(file, n, width, ctrl.signal);
      if (mine !== this.seq) return;
      const old = this.view()?.url;
      this.view.set({ url: URL.createObjectURL(r.blob), widthPt: r.widthPt, heightPt: r.heightPt });
      if (old) URL.revokeObjectURL(old);
    } catch (e) {
      if (mine === this.seq) this.previewError.set(this.i18n.t(e instanceof Error ? e.message : 'Could not read this PDF.'));
    } finally {
      if (mine === this.seq) this.loading.set(false);
    }
  }

  protected onSignature(s: SignaturePicture | null): void {
    this.signature.set(s);
  }

  protected go(delta: number): void {
    const n = Math.max(1, Math.min(this.pageCount(), this.page() + delta));
    if (n !== this.page()) { this.page.set(n); this.selected.set(null); }
  }

  protected goTo(ev: Event): void {
    const n = Math.round(Number((ev.target as HTMLInputElement).value));
    const to = Number.isFinite(n) ? Math.max(1, Math.min(this.pageCount(), n)) : this.page();
    if (to !== this.page()) { this.page.set(to); this.selected.set(null); }
    (ev.target as HTMLInputElement).value = String(to);
  }

  protected place(): void {
    const s = this.signature();
    if (!s || this.placements().length >= MAX_PLACEMENTS) return;
    const rect = rectFor({ x: 0.36, y: 0.75, w: 0.28 }, s.aspect, this.shownAspect());
    this.placements.update((l) => [...l, { page: this.page() - 1, x: rect.x, y: rect.y, w: rect.w }]);
    this.selected.set(this.placements().length - 1);
    this.note.set(this.i18n.t('Signature placed on page {n}. Drag it to move it, or use the arrow keys.', { n: this.page() }));
    setTimeout(() => this.doc.querySelector<HTMLElement>('.ph.sel')?.focus());
  }

  protected copyToAll(i: number): void {
    const src = this.placements()[i];
    if (!src) return;
    const others = Array.from({ length: this.pageCount() }, (_, p) => p).filter((p) => !this.placements().some((q) => q.page === p && q.x === src.x && q.y === src.y && q.w === src.w));
    const room = MAX_PLACEMENTS - this.placements().length;
    this.placements.update((l) => [...l, ...others.slice(0, room).map((page) => ({ ...src, page }))]);
    this.note.set(others.length > room ? this.i18n.t('The signature was added to as many pages as fit (up to 100 in all).') : this.i18n.t('The signature is now on every page.'));
  }

  protected remove(i: number): void {
    this.placements.update((l) => l.filter((_, k) => k !== i));
    this.selected.set(null);
    this.note.set(this.i18n.t('Signature removed.'));
    setTimeout(() => this.doc.querySelector<HTMLElement>('.place-btn')?.focus());
  }

  protected select(i: number): void { this.selected.set(i); }

  protected style(r: ShownRect): Record<string, string> {
    return { left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` };
  }

  // Pointer: move and resize --------------------------------------------------------------------------------------------

  protected startDrag(ev: PointerEvent, index: number, mode: 'move' | 'size'): void {
    ev.preventDefault();
    ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    const p = this.placements()[index];
    this.selected.set(index);
    this.drag = { index, mode, startX: ev.clientX, startY: ev.clientY, start: { ...p } };
  }

  protected dragMove(ev: PointerEvent): void {
    const d = this.drag;
    const box = this.stage()?.nativeElement.getBoundingClientRect();
    if (!d || !box || box.width === 0 || box.height === 0) return;
    const dx = (ev.clientX - d.startX) / box.width;
    const dy = (ev.clientY - d.startY) / box.height;
    this.update(d.index, d.mode === 'move' ? { x: d.start.x + dx, y: d.start.y + dy, w: d.start.w } : { x: d.start.x, y: d.start.y, w: d.start.w + dx });
  }

  protected dragEnd(): void { this.drag = null; }

  private update(index: number, next: { x: number; y: number; w: number }): void {
    const s = this.signature();
    if (!s) return;
    const r = rectFor(next, s.aspect, this.shownAspect());
    this.placements.update((l) => l.map((p, i) => (i === index ? { ...p, x: r.x, y: r.y, w: r.w } : p)));
  }

  /** Arrow keys nudge (Shift: ten times as far), + and - resize, Delete removes. */
  protected onKey(ev: KeyboardEvent, index: number): void {
    const p = this.placements()[index];
    if (!p) return;
    const step = ev.shiftKey ? STEP * 10 : STEP;
    const move = (dx: number, dy: number) => { ev.preventDefault(); this.update(index, { x: p.x + dx, y: p.y + dy, w: p.w }); };
    switch (ev.key) {
      case 'ArrowLeft': return move(-step, 0);
      case 'ArrowRight': return move(step, 0);
      case 'ArrowUp': return move(0, -step);
      case 'ArrowDown': return move(0, step);
      case '+': case '=': ev.preventDefault(); return this.update(index, { ...p, w: p.w + step });
      case '-': case '_': ev.preventDefault(); return this.update(index, { ...p, w: p.w - step });
      case 'Delete': ev.preventDefault(); return this.remove(index);
    }
  }

  protected save(): void {
    const s = this.signature();
    if (!s || !this.canApply()) return;
    this.apply.emit({ png: s.png, placements: this.placements() });
  }
}
