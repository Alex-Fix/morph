import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { StatsService } from '../../core/stats/stats.service';
import { EXT, OutFormat, baseName, formatBytes, limitPixels } from '../photo/photo';
import { decode, reencode } from '../photo/canvas';
import { buildZip, uniqueNames, ZipError } from '../../core/files/zip';
import { FileHandoff } from '../../core/files/file-handoff';
import { ANY_IMAGE, ImageRule, checkImageFile, imageProblemText } from '../../core/files/image-check';
import { RejectedFile, rejectedFilesText } from '../../core/files/rejected-file';
import { FileDrop } from '../../shared/file-drop';
import { ResultArea, resultView } from '../../shared/result-view';

interface Entry { file: File; status: 'waiting' | 'working' | 'done' | 'failed'; outSize?: number; error?: string }

const MAX_FILES = 200;
/** A damaged image shows when it is converted: opening 200 images first would take too long. */
const RULE: ImageRule = { ...ANY_IMAGE, maxBytes: 100 * 1024 * 1024 };

@Component({
  selector: 'app-batch-page',
  imports: [FormsModule, FileDrop, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './batch-page.html',
  styleUrl: '../../shared/tool-page.scss',
  // The summary keeps room for a whole word; on narrow screens the ZIP button moves below it.
  styles: '.row .value { flex-basis: 160px; }',
})
export class BatchPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private blobs = new Map<number, { name: string; data: Uint8Array }>();
  private runId = 0;
  private zipUrl: string | null = null;

  protected readonly bytes = formatBytes;
  protected readonly formats: readonly { id: OutFormat; label: string }[] = [
    { id: 'jpeg', label: 'JPEG' }, { id: 'webp', label: 'WebP' }, { id: 'png', label: 'PNG' },
  ];
  protected readonly entries = signal<Entry[]>([]);
  protected readonly format = signal<OutFormat>('jpeg');
  protected readonly quality = signal(82);
  protected readonly maxEdge = signal<number | null>(null);
  protected readonly note = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly zip = signal<{ url: string; name: string; size: number; count: number } | null>(null);
  /** Which of the last chosen files were not added, and why. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly name = computed(() => { const n = this.entries().length; return n ? this.i18n.t(n === 1 ? '{n} image' : '{n} images', { n }) : null; });
  protected readonly total = computed(() => this.entries().reduce((sum, e) => sum + e.file.size, 0));
  protected readonly done = computed(() => this.entries().filter((e) => e.status === 'done').length);
  protected readonly failed = computed(() => this.entries().filter((e) => e.status === 'failed').length);
  protected readonly lossy = computed(() => this.format() !== 'png');

  constructor() {
    const held = inject(FileHandoff).take('batch');
    if (held) this.add(held);
    inject(DestroyRef).onDestroy(() => {
      this.runId++;
      this.revoke();
    });
  }

  private revoke() {
    if (this.zipUrl) URL.revokeObjectURL(this.zipUrl);
    this.zipUrl = null;
    this.zip.set(null);
  }

  protected add(list: File[]) {
    if (this.busy()) return;
    this.view.start();
    const good: File[] = [];
    const bad: RejectedFile[] = [];
    for (const file of list) {
      const problem = checkImageFile(file, RULE);
      if (problem) bad.push({ name: file.name, reason: imageProblemText(this.i18n, problem, RULE) });
      else good.push(file);
    }
    const room = MAX_FILES - this.entries().length;
    this.note.set(good.length > room ? this.i18n.t('Only the first {max} images are used.', { max: MAX_FILES }) : null);
    this.rejected.set(rejectedFilesText(this.i18n, bad));
    if (bad.length) this.view.error();
    else this.view.cancel(); // the images are only listed; Convert makes the result
    if (good.length === 0 || room <= 0) return;
    this.reset();
    this.entries.update((e) => [...e, ...good.slice(0, room).map((file) => ({ file, status: 'waiting' as const }))]);
  }

  protected remove(i: number) {
    if (this.busy()) return;
    this.reset();
    this.entries.update((e) => e.filter((_, k) => k !== i));
  }

  protected clear() {
    if (this.busy()) return;
    this.reset();
    this.entries.set([]);
    this.note.set(null);
    this.rejected.set(null);
  }

  private reset() {
    this.revoke();
    this.blobs.clear();
    this.entries.update((e) => e.map((x) => ({ file: x.file, status: 'waiting' as const })));
  }

  /** Changing a setting makes a finished ZIP out of date, so it is withdrawn. */
  protected setFormat(f: OutFormat) {
    this.format.set(f);
    this.revoke();
  }

  protected setQuality(q: number) {
    this.quality.set(q);
    this.revoke();
  }

  protected setMaxEdge(v: number | null) {
    this.revoke();
    this.maxEdge.set(v === null || String(v) === '' || Number(v) < 1 ? null : Math.min(8192, Math.floor(Number(v))));
  }

  protected cancel() {
    this.runId++;
    this.view.cancel();
    this.busy.set(false);
    this.entries.update((e) => e.map((x) => (x.status === 'working' || x.status === 'waiting' ? { ...x, status: 'waiting' as const } : x)));
    this.note.set(this.i18n.t('Cancelled. Finished images were not zipped; press Convert to start again.'));
  }

  protected async run() {
    if (this.busy() || this.entries().length === 0) return;
    this.view.start();
    const id = ++this.runId;
    this.reset();
    this.note.set(null);
    this.rejected.set(null);
    this.busy.set(true);
    const format = this.format();
    const q = this.quality() / 100;
    const edge = this.maxEdge();
    const patch = (i: number, p: Partial<Entry>) => this.entries.update((e) => e.map((x, k) => (k === i ? { ...x, ...p } : x)));
    let total = 0;
    try {
      for (let i = 0; i < this.entries().length; i++) {
        if (id !== this.runId) return;
        const file = this.entries()[i].file;
        patch(i, { status: 'working' });
        try {
          const d = await decode(file);
          if (id !== this.runId) {
            d.bitmap.close();
            return;
          }
          try {
            let w = d.width, h = d.height;
            if (edge && Math.max(w, h) > edge) {
              const s = edge / Math.max(w, h);
              w = Math.max(1, Math.round(w * s));
              h = Math.max(1, Math.round(h * s));
            }
            const lim = limitPixels(w, h);
            const blob = await reencode(d.bitmap, lim.width, lim.height, format, q);
            const data = new Uint8Array(await blob.arrayBuffer());
            if (id !== this.runId) return;
            this.blobs.set(i, { name: `${baseName(file.name)}.${EXT[format]}`, data });
            total += file.size;
            patch(i, { status: 'done', outSize: data.length });
          } finally {
            d.bitmap.close();
          }
        } catch (e) {
          if (id !== this.runId) return;
          patch(i, { status: 'failed', error: e instanceof Error ? e.message : 'Could not convert this image.' });
        }
      }
      if (id !== this.runId) return;
      const ordered = [...this.blobs.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
      if (ordered.length === 0) {
        this.note.set(this.i18n.t('None of the images could be converted.'));
        this.view.error();
        return;
      }
      const names = uniqueNames(ordered.map((o) => o.name));
      const blob = buildZip(ordered.map((o, i) => ({ name: names[i], data: o.data })));
      this.zipUrl = URL.createObjectURL(blob);
      this.blobs.clear();
      this.zip.set({ url: this.zipUrl, name: 'images.zip', size: blob.size, count: ordered.length });
      this.view.show();
      void this.stats.record({ tool: 'batch', converter: `images-to-${EXT[format]}`, inputExt: 'img', outputExt: 'zip', sizeBytes: total });
    } catch (e) {
      this.note.set(this.i18n.t(e instanceof ZipError ? e.message : 'Something went wrong.'));
      this.view.error();
    } finally {
      if (id === this.runId) this.busy.set(false);
    }
  }
}
