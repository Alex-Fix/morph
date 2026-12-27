import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { imageExtensionOf } from '../../core/stats/known-ext';
import { StatsService } from '../../core/stats/stats.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { ASPECTS, Aspect, EditError, HTML_SNIPPET, ICON_SIZES, ICO_SIZES, Rect, Transform, baseName, buildIco, centeredCrop, clampRect, turnedSize } from './edit';
import { Source, cropped, decode, squareIcon, toBlob, transformed } from './canvas';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { followTab } from '../../core/search/follow-tab';
import { Tab, knownTab, tabList } from '../../core/search/tabs';
import { FileHandoff } from '../../core/files/file-handoff';
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { ANY_IMAGE, checkImage, checkImageFile, decodeProblem, firstImage, imageProblemText } from '../../core/files/image-check';
import { rejectedFileText } from '../../core/files/rejected-file';
import { FileDrop } from '../../shared/file-drop';
import { ResultArea, resultView } from '../../shared/result-view';

type Mode = Tab<'imgedit'>;
type Fmt = 'png' | 'jpeg' | 'webp';
const MIME: Record<Fmt, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
const EXT: Record<Fmt, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' };

interface Item { url: string; name: string; label: string }

/** One of the two pictures to compare, with its own drop zone. */
class Slot {
  readonly file = signal<{ name: string; size: string; url: string } | null>(null);
  readonly rejected = signal<string | null>(null);
  readonly check = new FileCheck();
  constructor(readonly heading: string, readonly again: string) {}
}

const sizeText = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

@Component({
  selector: 'app-imgedit-page',
  imports: [FormsModule, FileDrop, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './imgedit-page.html',
  styleUrl: './imgedit-page.scss',
})
export class ImgeditPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  protected readonly headTag = '<head>';
  private readonly stats = inject(StatsService);
  private urls: string[] = [];
  private src: Source | null = null;
  protected readonly version = signal(0);
  private runId = 0;
  private readonly preview = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly modes = tabList('imgedit');
  protected readonly aspects = ASPECTS;
  protected readonly formats: readonly Fmt[] = ['png', 'jpeg', 'webp'];
  protected readonly mode = signal<Mode>('edit');
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly copied = signal(false);
  /** Why the last chosen file was not opened. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly check = new FileCheck();
  private readonly file = signal<{ name: string; size: number } | null>(null);
  protected readonly fileName = computed(() => { const f = this.file(); return f && (f.name || this.i18n.t('Pasted image')); });
  protected readonly detail = computed(() => { const f = this.file(); const s = this.size(); return f && s ? `${s.w} × ${s.h} px · ${sizeText(f.size)}` : ''; });
  protected readonly size = signal<{ w: number; h: number } | null>(null);

  // edit
  protected readonly t = signal<Transform>({ turns: 0, flipH: false, flipV: false });
  protected readonly aspect = signal<Aspect>('free');
  protected readonly rect = signal<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  protected readonly format = signal<Fmt>('png');
  protected readonly quality = signal(90);
  protected readonly result = signal<Item | null>(null);
  protected readonly notice = signal<string | null>(null);
  private readonly full = computed(() => {
    this.version();
    if (!this.src) return null;
    try {
      return transformed(this.src, this.t());
    } catch {
      return null;
    }
  });
  protected readonly turned = computed(() => {
    const s = this.size();
    return s ? turnedSize(s.w, s.h, this.t().turns) : null;
  });

  // icons
  protected readonly icons = signal<Item[]>([]);
  protected readonly snippet = HTML_SNIPPET;

  // compare
  protected readonly slots = [new Slot('First image', 'Change first image'), new Slot('Second image', 'Change second image')] as const;
  protected readonly split = signal(50);
  protected readonly compareMode = signal<'slide' | 'fade'>('slide');

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.revokeAll();
      this.src?.bitmap.close();
    });
    // Redraw the preview whenever the transform, crop or image changes. The transformed image is cached.
    effect(() => {
      const canvas = this.preview()?.nativeElement;
      const full = this.full();
      const r = this.rect();
      if (!canvas || !full || this.mode() !== 'edit') return;
      const k = Math.min(1, 640 / full.width);
      canvas.width = Math.max(1, Math.round(full.width * k));
      canvas.height = Math.max(1, Math.round(full.height * k));
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(full, 0, 0, canvas.width, canvas.height);
      const rr = { x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k };
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.rect(0, 0, canvas.width, canvas.height);
      ctx.rect(rr.x, rr.y, rr.w, rr.h);
      ctx.fill('evenodd');
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000';
      ctx.strokeRect(rr.x, rr.y, rr.w, rr.h);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#fff';
      ctx.strokeRect(rr.x, rr.y, rr.w, rr.h);
    });
    const held = inject(FileHandoff).takeWithMode('imgedit');
    if (held) {
      const tab = knownTab('imgedit', held.mode);
      if (tab) this.setMode(tab);
      if (this.mode() === 'compare') void this.compareAll(held.files);
      else void this.load(held.files[0]);
    }
    followTab('imgedit', (tab) => this.setMode(tab));
  }

  protected setMode(m: Mode) {
    this.mode.set(m);
    this.error.set(null);
    this.rejected.set(null);
    for (const s of this.slots) s.rejected.set(null);
    this.copied.set(false);
  }

  private revokeAll() {
    this.urls.forEach((u) => URL.revokeObjectURL(u));
    this.urls = [];
  }

  private release(url: string | undefined) {
    if (!url) return;
    URL.revokeObjectURL(url);
    this.urls = this.urls.filter((u) => u !== url);
  }

  private setResult(item: Item | null) {
    this.release(this.result()?.url);
    this.result.set(item);
  }

  private setIcons(items: Item[]) {
    this.icons().forEach((i) => this.release(i.url));
    this.icons.set(items);
  }

  private url(blob: Blob): string {
    const u = URL.createObjectURL(blob);
    this.urls.push(u);
    return u;
  }

  protected onFiles(files: File[]) {
    void this.load(firstImage(files, ANY_IMAGE)!);
  }

  protected async compareWith(slot: Slot, files: File[]) {
    const file = firstImage(files, ANY_IMAGE)!;
    this.view.start();
    slot.rejected.set(null);
    const problem = await slot.check.check(() => checkImage(file, ANY_IMAGE));
    if (problem === OVERTAKEN) return;
    if (problem) {
      slot.rejected.set(rejectedFileText(this.i18n, file.name, imageProblemText(this.i18n, problem, ANY_IMAGE), slot.file()?.name));
      this.view.error();
      return;
    }
    this.view.cancel();
    this.release(slot.file()?.url);
    slot.file.set({ name: file.name, size: sizeText(file.size), url: this.url(file) });
  }

  /** One after the other: two large photos at once may not fit in a phone. Not the second when the page was left or that zone was used meanwhile. */
  private async compareAll(files: File[]) {
    const [first, second] = this.slots;
    const round = second.check.round(); // also changes when the page is left
    await this.compareWith(first, [files[0]]);
    if (files[1] && !second.file() && second.check.round() === round) await this.compareWith(second, [files[1]]);
  }

  private async load(file: File) {
    if (this.busy()) return;
    this.view.start();
    this.rejected.set(null);
    const next = await this.check.check(async () => {
      const problem = checkImageFile(file, ANY_IMAGE);
      if (problem) return problem;
      return decode(file).catch(() => decodeProblem(file));
    }, (s) => { if (typeof s !== 'string') s.bitmap.close(); });
    if (next === OVERTAKEN) return;
    if (typeof next === 'string') {
      this.rejected.set(rejectedFileText(this.i18n, file.name, imageProblemText(this.i18n, next, ANY_IMAGE), this.file()?.name));
      this.view.error();
      return;
    }
    this.view.cancel(); // the picture is only open; a button makes the result
    this.runId++;
    this.error.set(null);
    this.src?.bitmap.close();
    this.src = next;
    this.file.set({ name: file.name, size: file.size });
    this.size.set({ w: next.width, h: next.height });
    this.t.set({ turns: 0, flipH: false, flipV: false });
    this.aspect.set('free');
    this.rect.set({ x: 0, y: 0, w: next.width, h: next.height });
    this.setResult(null);
    this.setIcons([]);
    this.version.update((v) => v + 1);
    this.notice.set(next.scaled ? 'This photo is very large, so it was scaled down to fit what your browser can edit.' : null);
    void this.stats.record({ tool: 'imgedit', converter: 'open', inputExt: imageExtensionOf(file.name), sizeBytes: file.size });
  }

  // --- edit ---
  protected turn(d: 1 | -1) {
    this.t.update((t) => ({ ...t, turns: (t.turns + d + 4) % 4 }));
    this.resetCrop();
  }

  protected flip(axis: 'h' | 'v') {
    this.t.update((t) => (axis === 'h' ? { ...t, flipH: !t.flipH } : { ...t, flipV: !t.flipV }));
    // Mirror the crop so it keeps covering the same part of the picture.
    const s = this.turned();
    if (s) {
      const r = this.rect();
      this.rect.set(axis === 'h' ? { ...r, x: s.w - r.x - r.w } : { ...r, y: s.h - r.y - r.h });
    }
    this.setResult(null);
  }

  private resetCrop() {
    const s = this.turned();
    if (s) this.rect.set(centeredCrop(s.w, s.h, this.aspect()));
    this.result.set(null);
  }

  protected setAspect(a: Aspect) {
    this.aspect.set(a);
    this.resetCrop();
  }

  protected setRect(key: keyof Rect, v: number | null) {
    const s = this.turned();
    if (!s || v === null || String(v) === '') return;
    this.rect.set(clampRect({ ...this.rect(), [key]: Number(v) }, s.w, s.h));
    this.aspect.set('free');
    this.setResult(null);
  }

  /** Shows the clamped value again if what was typed was out of range. */
  protected syncRect(ev: Event, key: keyof Rect) {
    (ev.target as HTMLInputElement).value = String(this.rect()[key]);
  }

  protected setFormat(f: Fmt) {
    this.format.set(f);
    this.setResult(null);
  }

  protected setQuality(q: number) {
    this.quality.set(q);
    this.setResult(null);
  }

  protected async apply() {
    if (!this.src || this.busy()) return;
    this.view.start();
    const id = this.runId;
    this.busy.set(true);
    this.error.set(null);
    try {
      const f = this.format();
      const out = cropped(transformed(this.src, this.t()), this.rect(), f === 'jpeg');
      const blob = await toBlob(out, MIME[f], f === 'png' ? undefined : this.quality() / 100);
      if (id !== this.runId) return;
      this.setResult({ url: this.url(blob), name: `${baseName(this.file()?.name ?? '')}-edited.${EXT[f]}`, label: `${out.width} × ${out.height} · ${f.toUpperCase()} · ${(blob.size / 1024).toFixed(1)} KB` });
      this.view.show();
      void this.stats.record({ tool: 'imgedit', converter: 'edit', inputExt: 'img', outputExt: EXT[f], sizeBytes: blob.size });
    } catch (e) {
      this.error.set(e instanceof ToolError || e instanceof EditError ? e.message : 'Something went wrong.');
      this.view.error();
    } finally {
      this.busy.set(false);
    }
  }

  // --- icons ---
  protected async makeIcons() {
    if (!this.src || this.busy()) return;
    this.view.start();
    const id = this.runId;
    const src = this.src;
    this.busy.set(true);
    this.error.set(null);
    try {
      const items: Item[] = [];
      const pngs = new Map<number, Uint8Array>();
      for (const s of ICON_SIZES) {
        const blob = await toBlob(squareIcon(src, s), 'image/png');
        if (id !== this.runId) return;
        pngs.set(s, new Uint8Array(await blob.arrayBuffer()));
        const file = s === 180 ? 'apple-touch-icon.png' : s === 32 ? 'favicon-32.png' : `icon-${s}.png`;
        items.push({ url: this.url(blob), name: file, label: `${s} × ${s} PNG` });
      }
      const ico = buildIco(ICO_SIZES.map((s) => ({ size: s, png: pngs.get(s)! })));
      items.unshift({ url: this.url(new Blob([ico as BlobPart], { type: 'image/x-icon' })), name: 'favicon.ico', label: '16, 32 and 48 px ICO' });
      if (id !== this.runId) return;
      this.setIcons(items);
      this.view.show();
      void this.stats.record({ tool: 'imgedit', converter: 'icons', inputExt: 'img', outputExt: 'png', sizeBytes: [...pngs.values()].reduce((n, p) => n + p.length, 0) });
    } catch (e) {
      this.error.set(e instanceof ToolError ? e.message : 'Something went wrong.');
      this.view.error();
    } finally {
      this.busy.set(false);
    }
  }

  protected async copySnippet() {
    await copyText(HTML_SNIPPET);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }
}
