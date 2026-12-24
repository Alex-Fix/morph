import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { FileHandoff } from '../../core/files/file-handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { StatsService } from '../../core/stats/stats.service';
import { ToolAbortedError } from '../../core/tool-runner/tool-runner';
import { BG_FAILURE_TEXT, BgError, BgFailure } from './bg-model';
import { Background, compose, parseHexColor } from './bg-compose';
import { buildMask, BrushMode, paintStroke } from './bg-mask';
import { StrokeHistory } from './bg-history';
import { BG_IMAGE, MAX_SIDE, PREVIEW_SIDE, detectKind, fitWithin, formatBytes, outputName, viewZoom } from './bg-image';
import { Decoded, decodeImage, drawPixels, encode, pixelsAt } from './bg-canvas';
import { BgModelService } from './bg-model.service';
import { ORT_MJS_URL, ORT_WASM_URL } from './bg-assets';
import { BGREMOVE_RUNNER } from './bgremove-runner';
import { BgEvent } from './bg-job';
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { ImageProblem, checkImageFile, decodeProblem, firstImage, imageProblemText } from '../../core/files/image-check';
import { rejectedFileText } from '../../core/files/rejected-file';
import { FileDrop } from '../../shared/file-drop';
import { ResultArea, resultView } from '../../shared/result-view';

type Kind = 'transparent' | 'color' | 'blur';
type Tool = 'off' | BrushMode;
type Stage = 'model' | 'loading' | 'running' | 'saving';

/** What the page says after an action: about the brush (shown under the picture) or anything else (shown by the download buttons). */
interface Note { text: string; brush: boolean }

interface Picture {
  name: string;
  size: number;
  ext: string;
  decoded: Decoded;
  /** The picture at preview size, as pixels. */
  preview: Uint8ClampedArray;
  pw: number;
  ph: number;
  /** The picture at the model's size. */
  small: Uint8ClampedArray;
}

@Component({
  selector: 'app-bgremove-page',
  imports: [FileDrop, ResultArea],
  providers: [BgModelService],
  host: { '(document:paste)': 'onPaste($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bgremove-page.html',
  styleUrl: './bgremove-page.scss',
})
export class BgRemovePage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly outcome = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  protected readonly model = inject(BgModelService);
  private readonly runner = inject(BGREMOVE_RUNNER);
  private readonly stats = inject(StatsService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly picker = viewChild.required(FileDrop);
  private readonly view = viewChild<ElementRef<HTMLCanvasElement>>('view');

  protected readonly picture = signal<Picture | null>(null);
  /** The model's mask of the current picture (model size). Null until it has been computed. */
  protected readonly mask = signal<{ data: Uint8Array; size: number } | null>(null);
  protected readonly stage = signal<Stage | null>(null);
  protected readonly failure = signal<BgFailure | null>(null);
  protected readonly notice = signal<Note | null>(null);
  /** Why the last chosen file was not opened. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly check = new FileCheck();
  protected readonly detail = computed(() => { const p = this.picture(); return p ? `${p.decoded.width} × ${p.decoded.height} · ${formatBytes(p.size)}` : ''; });
  protected readonly copied = signal(false);

  protected readonly kind = signal<Kind>('transparent');
  protected readonly color = signal('#ffffff');
  protected readonly blur = signal(4);
  protected readonly sharpness = signal(50);
  protected readonly feather = signal(0);
  protected readonly tool = signal<Tool>('off');
  protected readonly brushSize = signal(5);
  protected readonly showOriginal = signal(false);
  /** Counts brush strokes so the preview is composed again. */
  private readonly editVersion = signal(0);
  protected readonly hasEdits = signal(false);
  /** The brush was on at least once: the undo buttons then stay in place, so the panel does not jump. */
  protected readonly brushUsed = signal(false);
  /** How many strokes can be undone one by one. */
  protected readonly strokes = signal(0);
  /** The keyboard cursor, in preview pixels. Null until the picture is focused. */
  protected readonly kbPoint = signal<{ x: number; y: number } | null>(null);
  protected readonly kbPainting = signal(false);
  protected readonly canvasFocused = signal(false);

  protected readonly bytes = formatBytes;
  protected readonly busy = computed(() => this.stage() !== null);
  protected readonly downloading = computed(() => this.model.status() === 'downloading');
  protected readonly modelPct = computed(() => Math.min(100, Math.round((this.model.savedBytes() / this.model.model.bytes) * 100)));
  protected readonly stageText = computed(() => {
    switch (this.stage()) {
      case 'model': return this.i18n.t('Downloading the model…');
      case 'loading': return this.i18n.t('Loading the model…');
      case 'running': return this.i18n.t('Removing the background…');
      case 'saving': return this.i18n.t('Preparing the file…');
      default: return '';
    }
  });
  /** Where the keyboard cursor is drawn, as percentages of the picture, and its size. */
  protected readonly cursorStyle = computed(() => {
    const p = this.kbPoint();
    const pic = this.picture();
    if (!p || !pic) return null;
    return { left: `${(p.x / pic.pw) * 100}%`, top: `${(p.y / pic.ph) * 100}%`, width: `${(this.radius(pic) * 200) / pic.pw}%` };
  });
  /** What the screen-reader live region says. Download progress is announced in quarters, not every percent. */
  protected readonly announce = computed(() => {
    const text = this.stageText();
    if (!text) return this.notice()?.text ?? '';
    if (this.stage() === 'model') return `${text} ${Math.min(100, Math.floor(this.modelPct() / 25) * 25)}%`;
    return text;
  });
  protected readonly brushNote = computed(() => { const n = this.notice(); return n?.brush ? n.text : ''; });
  protected readonly fileNote = computed(() => {
    if (this.stage() === 'saving') return this.stageText();
    const n = this.notice();
    return n && !n.brush ? n.text : '';
  });
  /** How much a small picture is enlarged on screen, so it can be painted on. The file keeps its own size. */
  protected readonly zoom = computed(() => { const p = this.picture(); return p ? viewZoom(p.pw, p.ph) : 1; });
  protected readonly viewWidth = computed(() => {
    const p = this.picture();
    return p ? `min(100%, ${Math.round(p.pw * this.zoom())}px, ${(70 * p.pw) / p.ph}vh)` : null;
  });
  protected readonly failureText = computed(() => { const f = this.failure(); return f ? this.i18n.t(BG_FAILURE_TEXT[f]) : ''; });
  protected readonly canRetry = computed(() => this.failure() !== null && this.picture() !== null);
  protected readonly ready = computed(() => this.picture() !== null && this.mask() !== null && !this.busy());
  /** Not while another picture is being opened: it would take this one's place in the middle of writing the file. */
  protected readonly canSave = computed(() => this.ready() && !this.check.running());

  private abort?: AbortController;
  private edit: Int16Array | null = null;
  private readonly history = new StrokeHistory();
  private frame = 0;
  private lastPoint: { x: number; y: number } | null = null;
  /** The pointer that is painting; a second finger is ignored until it lifts. */
  private painting: number | null = null;
  private runId = 0;

  constructor() {
    const held = inject(FileHandoff).take('bgremove');
    if (held) void this.load(held[0], false);
    afterNextRender(() => void this.model.refresh(), { injector: this.injector });
    effect(() => {
      // Everything the preview depends on; the drawing itself runs outside of tracking.
      this.picture(); this.mask(); this.kind(); this.color(); this.blur(); this.sharpness(); this.feather(); this.editVersion(); this.showOriginal(); this.view();
      untracked(() => this.schedule());
    });
    effect(() => {
      // Each model state has its own button. This runs before the page is drawn again, so a focused button that is about to go still has the focus.
      const ready = this.model.status() === 'ready';
      if (this.focusIn('.model')) this.refocus(ready ? undefined : '.model');
    });
    inject(DestroyRef).onDestroy(() => {
      this.abort?.abort();
      this.model.cancel();
      this.runner.dispose();
      cancelAnimationFrame(this.frame);
      this.picture()?.decoded.bitmap.close();
    });
  }

  protected onFiles(files: File[]) {
    // With several files the page stays at the line that says the others were left out; the result is only announced.
    void this.load(firstImage(files, BG_IMAGE)!, files.length === 1);
  }

  protected onPaste(ev: ClipboardEvent) {
    const item = Array.from(ev.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
    if (!item) return;
    ev.preventDefault();
    void this.load(item);
  }

  private say(text: string) { this.notice.set({ text, brush: false }); }

  /** Stops whatever runs: a model download, or the model itself (which ends its worker). */
  protected cancel() {
    this.runId++;
    this.check.cancel();
    this.abort?.abort();
    this.model.cancel();
    this.runner.dispose();
    this.endStage();
    this.say(this.i18n.t('Stopped.'));
  }

  /** Ends the stage. Its Cancel button goes away, so a focus on it moves to the file picker. */
  private endStage() {
    const held = this.focusIn('.work');
    this.stage.set(null);
    if (held) this.refocus();
  }

  private focusIn(selector: string): boolean {
    const el = document.activeElement;
    return !!el?.closest(selector) && this.host.nativeElement.contains(el);
  }

  /** Once the page is drawn again: when the focused button has gone, focuses the first button in `selector`, else the file picker. */
  private refocus(selector?: string) {
    afterNextRender(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      const next = selector ? this.host.nativeElement.querySelector<HTMLElement>(`${selector} button:not([disabled])`) : null;
      (next ?? this.picker()).focus();
    }, { injector: this.injector });
  }

  protected retry() {
    const held = this.focusIn('.err');
    if (this.picture()) {
      this.outcome.start();
      void this.segment(this.picture()!);
    }
    if (held) this.refocus('.work');
  }

  protected downloadModel() {
    void this.model.bytes().catch(() => undefined);
  }

  /** `reveal` is false for a picture that came with the page: nothing was pressed here, so the focus stays. */
  private async load(file: File, reveal = true) {
    if (this.stage() === 'saving') return; // the file is being written from the current picture; wait for it
    this.outcome.start();
    this.rejected.set(null);
    // The open picture stays, and a run on it goes on, until the new one is fine.
    const next = await this.check.check(() => this.read(file), (p) => { if (typeof p === 'object') p.decoded.bitmap.close(); });
    if (next === OVERTAKEN) return;
    if (typeof next === 'string') {
      const reason = next === 'memory' ? this.i18n.t(BG_FAILURE_TEXT.memory) : imageProblemText(this.i18n, next, BG_IMAGE);
      this.rejected.set(rejectedFileText(this.i18n, file.name, reason, this.picture()?.name));
      this.outcome.error();
      return;
    }
    this.abort?.abort();
    this.picture()?.decoded.bitmap.close();
    this.mask.set(null);
    this.resetEdits();
    this.picture.set(next);
    await this.segment(next, reveal);
  }

  /** Opens the file and takes the pixels that are needed from it. Nothing on the page changes yet. */
  private async read(file: File): Promise<Picture | ImageProblem | 'memory'> {
    const problem = checkImageFile(file, BG_IMAGE);
    if (problem) return problem;
    let decoded: Decoded | undefined;
    try {
      decoded = await decodeImage(file, MAX_SIDE);
      const prev = fitWithin(decoded.width, decoded.height, PREVIEW_SIDE);
      const size = this.model.model.size;
      return {
        name: file.name || this.i18n.t('Pasted image'),
        size: file.size,
        ext: detectKind(file.type, file.name) === 'jpeg' ? 'jpg' : (detectKind(file.type, file.name) ?? 'none'),
        decoded,
        preview: pixelsAt(decoded.bitmap, prev.width, prev.height),
        pw: prev.width,
        ph: prev.height,
        small: pixelsAt(decoded.bitmap, size, size),
      };
    } catch (e) {
      decoded?.bitmap.close();
      return e instanceof BgError && e.failure === 'memory' ? 'memory' : decodeProblem(file);
    }
  }

  private async segment(pic: Picture, reveal = true) {
    const run = ++this.runId;
    const ctrl = (this.abort = new AbortController());
    this.failure.set(null);
    this.notice.set(null);
    const report = { tool: 'bgremove', converter: 'bgremove', inputExt: pic.ext, outputExt: 'png', sizeBytes: pic.size };
    try {
      this.stage.set(this.model.status() === 'ready' ? 'loading' : 'model');
      const modelBytes = await this.model.bytes();
      if (run !== this.runId) return;
      const res = await this.runner.run(
        { model: this.model.model, modelBytes, rgba: pic.small, ortMjs: ORT_MJS_URL, ortWasm: ORT_WASM_URL },
        { signal: ctrl.signal, onEvent: (d) => { const e = d as BgEvent; if (e.type === 'stage' && run === this.runId) this.stage.set(e.stage); } },
      );
      if (run !== this.runId) return;
      this.mask.set({ data: res.mask, size: res.size });
      this.endStage();
      if (reveal) this.outcome.show();
      else this.outcome.announce();
      void this.stats.record(report);
    } catch (e) {
      if (run !== this.runId) return;
      this.endStage();
      if (e instanceof ToolAbortedError || (e instanceof DOMException && e.name === 'AbortError')) return;
      const f = e instanceof BgError ? e.failure : (e as { kind?: string })?.kind;
      const failure: BgFailure = f && f in BG_FAILURE_TEXT ? (f as BgFailure) : 'engine';
      this.failure.set(failure);
      this.outcome.error();
      // A fresh worker for the next try: a failed dynamic import of the engine is cached inside the old one.
      if (failure === 'engine') this.runner.dispose();
      void this.stats.record({ ...report, error: Object.assign(new Error(failure), { kind: failure }) });
    }
  }

  // ---- preview ----

  private background(): Background {
    const k = this.kind();
    if (k === 'color') return { kind: 'color', rgb: parseHexColor(this.color()) ?? [255, 255, 255] };
    if (k === 'blur') return { kind: 'blur', amount: this.blur() };
    return { kind: 'transparent' };
  }

  private schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.draw());
  }

  private draw() {
    const pic = this.picture();
    const canvas = this.view()?.nativeElement;
    if (!pic || !canvas) return;
    const m = this.mask();
    if (!m || this.showOriginal()) { drawPixels(canvas, new Uint8ClampedArray(pic.preview), pic.pw, pic.ph); return; }
    const mask = buildMask(m.data, m.size, m.size, pic.pw, pic.ph, this.maskSettings(), this.edit ? { data: this.edit, width: pic.pw, height: pic.ph } : undefined);
    drawPixels(canvas, compose(pic.preview, mask, pic.pw, pic.ph, this.background()), pic.pw, pic.ph);
  }

  private maskSettings() { return { sharpness: this.sharpness() / 100, feather: this.feather() }; }

  // ---- brush ----

  protected onPointerDown(ev: PointerEvent) {
    const pic = this.picture();
    if (this.tool() === 'off' || !pic || !this.mask() || ev.button > 0 || this.painting !== null) return;
    ev.preventDefault();
    this.stopKeyboardPainting(); // one stroke at a time, or the undo of the first would be lost
    this.painting = ev.pointerId;
    this.notice.set(null);
    (ev.target as HTMLElement).setPointerCapture(ev.pointerId);
    this.edit ??= new Int16Array(pic.pw * pic.ph);
    this.history.begin(this.edit);
    const p = this.point(ev, pic);
    this.lastPoint = p;
    this.stroke(p, p, pic);
  }

  protected onPointerMove(ev: PointerEvent) {
    const pic = this.picture();
    if (!pic || !this.lastPoint || ev.pointerId !== this.painting) return;
    const p = this.point(ev, pic);
    this.stroke(this.lastPoint, p, pic);
    this.lastPoint = p;
  }

  protected onPointerUp(ev: PointerEvent) {
    if (ev.pointerId !== this.painting) return;
    this.painting = null;
    if (this.lastPoint) this.endStroke();
    this.lastPoint = null;
  }

  /** Ends the stroke and returns whether it changed anything (only then it can be undone). */
  private endStroke(): boolean {
    const changed = !!this.edit && this.history.end(this.edit);
    if (changed) this.strokes.set(this.history.count);
    return changed;
  }

  private sayBrush(text: string) { this.notice.set({ text, brush: true }); }

  private radius(pic: Picture): number { return (this.brushSize() * Math.max(pic.pw, pic.ph)) / 200; }

  // ---- brush from the keyboard: arrows move a visible cursor, Space or Enter starts and stops painting ----

  protected onFocus() {
    const pic = this.picture();
    if (pic && !this.kbPoint()) this.kbPoint.set({ x: pic.pw / 2, y: pic.ph / 2 });
    this.canvasFocused.set(true);
  }

  protected onBlur() {
    this.stopKeyboardPainting();
    this.canvasFocused.set(false);
  }

  private stopKeyboardPainting() {
    if (!this.kbPainting()) return;
    this.kbPainting.set(false);
    const changed = this.endStroke();
    this.sayBrush(changed ? this.i18n.t('Painting stopped.') : this.i18n.t('Painting stopped. Nothing changed.'));
  }

  protected onKeyDown(ev: KeyboardEvent) {
    const pic = this.picture();
    const at = this.kbPoint();
    if (!pic || !at || this.tool() === 'off' || !this.mask()) return;
    const step = (Math.max(pic.pw, pic.ph) / (ev.shiftKey ? 10 : 50));
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (move) {
      ev.preventDefault();
      const to = { x: Math.min(pic.pw, Math.max(0, at.x + move[0] * step)), y: Math.min(pic.ph, Math.max(0, at.y + move[1] * step)) };
      this.kbPoint.set(to);
      if (this.kbPainting()) this.stroke(at, to, pic);
    } else if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      if (ev.repeat || this.painting !== null) return; // a held key would start and stop again and again
      if (this.kbPainting()) { this.stopKeyboardPainting(); return; }
      this.edit ??= new Int16Array(pic.pw * pic.ph);
      this.history.begin(this.edit);
      this.kbPainting.set(true);
      this.sayBrush(this.i18n.t('Painting started.'));
      this.stroke(at, at, pic);
    } else if (ev.key === 'Escape' && this.kbPainting()) {
      ev.preventDefault();
      this.stopKeyboardPainting();
    }
  }

  private point(ev: PointerEvent, pic: Picture) {
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: ((ev.clientX - rect.left) * pic.pw) / rect.width, y: ((ev.clientY - rect.top) * pic.ph) / rect.height };
  }

  private stroke(from: { x: number; y: number }, to: { x: number; y: number }, pic: Picture) {
    const mode = this.tool();
    if (mode === 'off' || !this.edit) return;
    if (paintStroke(this.edit, pic.pw, pic.ph, from, to, this.radius(pic), mode)) {
      this.hasEdits.set(true);
      this.editVersion.update((v) => v + 1);
    }
  }

  private resetEdits() {
    this.stopKeyboardPainting();
    this.edit = null;
    this.painting = null;
    this.lastPoint = null;
    this.history.clear();
    this.strokes.set(0);
    this.kbPoint.set(null);
    this.hasEdits.set(false);
  }

  protected resetBrush() {
    if (!this.hasEdits() || this.painting !== null) return;
    this.resetEdits();
    this.sayBrush(this.i18n.t('All brush strokes undone.'));
    this.editVersion.update((v) => v + 1);
  }

  protected undoStroke() {
    if (this.painting !== null) return; // the stroke being painted is not in the history yet
    this.stopKeyboardPainting(); // a tap on the button does not always take the focus from the picture
    if (!this.edit || !this.history.undo(this.edit)) return;
    this.strokes.set(this.history.count);
    this.hasEdits.set(this.edit.some((v) => v !== 0));
    this.editVersion.update((v) => v + 1);
    this.sayBrush(this.i18n.t('Last stroke undone.'));
  }

  // ---- settings ----

  protected toggleOriginal() { if (this.ready()) this.showOriginal.update((v) => !v); }
  protected setKind(k: Kind) { this.kind.set(k); }
  protected setTool(t: Tool) {
    this.stopKeyboardPainting();
    this.tool.set(t);
    if (t !== 'off') this.brushUsed.set(true);
  }
  protected num(ev: Event): number { return Number((ev.target as HTMLInputElement).value); }
  protected text(ev: Event): string { return (ev.target as HTMLInputElement).value; }

  // ---- output ----

  /** The cut-out at the full (capped) size as PNG or WebP. Composed once, here, from the same settings as the preview. */
  private async render(type: 'image/png' | 'image/webp'): Promise<Blob> {
    const pic = this.picture();
    const m = this.mask();
    if (!pic || !m) throw new BgError('engine');
    this.stage.set('saving');
    await new Promise((r) => setTimeout(r, 30)); // let the page show the message before the heavy part starts
    try {
      const { width: w, height: h, bitmap } = pic.decoded;
      const rgba = pixelsAt(bitmap, w, h);
      const mask = buildMask(m.data, m.size, m.size, w, h, this.maskSettings(), this.edit ? { data: this.edit, width: pic.pw, height: pic.ph } : undefined);
      return await encode(compose(rgba, mask, w, h, this.background()), w, h, type);
    } catch (e) {
      throw e instanceof BgError ? e : new BgError('memory');
    } finally {
      this.stage.set(null);
    }
  }

  protected async download(ext: 'png' | 'webp') {
    const pic = this.picture();
    if (!pic || !this.canSave()) return;
    this.failure.set(null);
    try {
      const blob = await this.render(ext === 'png' ? 'image/png' : 'image/webp');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = outputName(pic.name, ext);
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      this.say(this.i18n.t('Saved ({size}).', { size: formatBytes(blob.size) }));
    } catch (e) {
      this.failure.set(e instanceof BgError ? e.failure : 'memory');
    }
  }

  protected async copy() {
    if (!this.canSave()) return;
    this.failure.set(null);
    try {
      const clip = navigator.clipboard;
      if (!clip || typeof ClipboardItem === 'undefined') { this.say(this.i18n.t('Copying images is not available in this browser. Use Download instead.')); return; }
      await clip.write([new ClipboardItem({ 'image/png': this.render('image/png') })]);
      this.copied.set(true);
      this.say(this.i18n.t('Copied to the clipboard.'));
      setTimeout(() => this.copied.set(false), 2000);
    } catch (e) {
      if (e instanceof BgError) this.failure.set(e.failure);
      else this.say(this.i18n.t('The browser did not allow copying. Use Download instead.'));
    }
  }
}
