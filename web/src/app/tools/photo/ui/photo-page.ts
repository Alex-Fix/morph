import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToolError } from '../../../core/tool-runner/tool-runner';
import { StatsService } from '../../../core/stats/stats.service';
import { EXT, OutFormat, PageSize, PhotoError, baseName, fileName, formatBytes, targetSize } from '../domain/photo';
import { decode, reencode } from '../infrastructure/canvas';
import { imagesToPdf } from '../infrastructure/images-to-pdf';

type Mode = 'resize' | 'strip' | 'pdf';

interface Result {
  url: string;
  name: string;
  size: number;
  detail: string;
}

const MAX_FILES = 50;

@Component({
  selector: 'app-photo-page',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './photo-page.html',
  styleUrl: './photo-page.scss',
})
export class PhotoPage {
  private readonly stats = inject(StatsService);

  protected readonly modes: readonly { id: Mode; label: string }[] = [
    { id: 'resize', label: 'Resize & compress' },
    { id: 'strip', label: 'Remove metadata' },
    { id: 'pdf', label: 'Images to PDF' },
  ];
  protected readonly formats: readonly { id: OutFormat; label: string }[] = [
    { id: 'jpeg', label: 'JPEG' },
    { id: 'webp', label: 'WebP' },
    { id: 'png', label: 'PNG' },
  ];
  protected readonly sizes: readonly { id: PageSize; label: string }[] = [
    { id: 'fit', label: 'Same as image' },
    { id: 'a4', label: 'A4' },
    { id: 'letter', label: 'US Letter' },
  ];
  protected readonly bytes = formatBytes;

  protected readonly mode = signal<Mode>('resize');
  protected readonly files = signal<File[]>([]);
  protected readonly width = signal<number | null>(null);
  protected readonly height = signal<number | null>(null);
  protected readonly keepRatio = signal(true);
  protected readonly format = signal<OutFormat>('jpeg');
  protected readonly quality = signal(80);
  protected readonly pageSize = signal<PageSize>('fit');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly results = signal<Result[]>([]);
  protected readonly dragging = signal(false);
  protected readonly multiple = computed(() => this.mode() === 'pdf');
  protected readonly lossy = computed(() => this.format() !== 'png');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clearResults());
  }

  protected setMode(m: Mode) {
    this.mode.set(m);
    this.clearResults();
    this.error.set(null);
    if (m !== 'pdf' && this.files().length > 1) this.files.set(this.files().slice(0, 1));
  }

  protected onPick(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const list = Array.from(input.files ?? []);
    input.value = '';
    this.add(list);
  }

  protected onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(false);
    this.add(Array.from(ev.dataTransfer?.files ?? []));
  }

  protected onDragOver(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(true);
  }

  private add(list: File[]) {
    const images = list.filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(f.name));
    if (images.length === 0) return;
    this.clearResults();
    this.error.set(null);
    this.files.set(this.multiple() ? [...this.files(), ...images].slice(0, MAX_FILES) : [images[0]]);
  }

  protected remove(i: number) {
    this.files.set(this.files().filter((_, k) => k !== i));
    this.clearResults();
  }

  protected move(i: number, d: -1 | 1) {
    const a = [...this.files()];
    const j = i + d;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]];
    this.files.set(a);
    this.clearResults();
  }

  protected setNum(which: 'width' | 'height', v: number | null) {
    (which === 'width' ? this.width : this.height).set(v === null || String(v) === '' ? null : Number(v));
  }

  private clearResults() {
    for (const r of this.results()) URL.revokeObjectURL(r.url);
    this.results.set([]);
  }

  protected async run() {
    const files = this.files();
    if (files.length === 0 || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.clearResults();
    try {
      const out = this.mode() === 'pdf' ? await this.makePdf(files) : await this.makeImage(files[0]);
      this.results.set([out]);
      const ext = (files[0].name.split('.').pop() ?? '').toLowerCase();
      void this.stats.record({
        tool: 'photo',
        converter: this.mode(),
        inputExt: /^[a-z0-9]{1,8}$/.test(ext) ? ext : 'img',
        outputExt: this.mode() === 'pdf' ? 'pdf' : EXT[this.outFormat(files[0])],
        sizeBytes: files.reduce((n, f) => n + f.size, 0),
      });
    } catch (e) {
      this.error.set(e instanceof ToolError || e instanceof PhotoError ? e.message : 'Something went wrong.');
    } finally {
      this.busy.set(false);
    }
  }

  /** Metadata removal keeps the picture's own format when it can be encoded. */
  private outFormat(file: File): OutFormat {
    if (this.mode() === 'resize') return this.format();
    return file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpeg';
  }

  private async makeImage(file: File): Promise<Result> {
    const d = await decode(file);
    try {
      const resize = this.mode() === 'resize';
      const size = resize
        ? targetSize(d.width, d.height, { width: this.width(), height: this.height(), keepRatio: this.keepRatio() })
        : { width: d.width, height: d.height };
      const format = this.outFormat(file);
      const blob = await reencode(d.bitmap, size.width, size.height, format, resize ? this.quality() / 100 : 0.92);
      return {
        url: URL.createObjectURL(blob),
        name: fileName(file.name, resize ? 'resized' : 'clean', format),
        size: blob.size,
        detail: `${size.width} × ${size.height} · ${format.toUpperCase()} · ${formatBytes(file.size)} → ${formatBytes(blob.size)}`,
      };
    } finally {
      d.bitmap.close();
    }
  }

  private async makePdf(files: File[]): Promise<Result> {
    const blob = await imagesToPdf(files, this.pageSize());
    return {
      url: URL.createObjectURL(blob),
      name: `${baseName(files[0].name)}${files.length > 1 ? `-and-${files.length - 1}-more` : ''}.pdf`,
      size: blob.size,
      detail: `${files.length} ${files.length === 1 ? 'page' : 'pages'} · ${formatBytes(blob.size)}`,
    };
  }
}
