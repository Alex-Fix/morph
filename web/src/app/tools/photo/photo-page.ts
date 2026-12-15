import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { StatsService } from '../../core/stats/stats.service';
import { ExifItem, readExif } from './exif';
import { EXT, OutFormat, PageSize, PhotoError, baseName, fileName, formatBytes, limitPixels, targetSize } from './photo';
import { decode, reencode } from './canvas';
import { imagesToPdf } from './images-to-pdf';
import { I18n } from '../../core/i18n/i18n.service';
import { FileHandoff } from '../../core/files/file-handoff';

type Mode = 'resize' | 'strip' | 'pdf';

interface Result {
  url: string;
  name: string;
  size: number;
  detail: string;
  /** The settings this result was made with; it is hidden once they change. */
  key: string;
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
  protected readonly i18n = inject(I18n);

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
  protected readonly note = signal<string | null>(null);
  protected readonly progress = signal<string | null>(null);
  private runId = 0;
  private readonly settingsKey = computed(() =>
    JSON.stringify([this.mode(), this.files().map((f) => [f.name, f.size, f.lastModified]), this.width(), this.height(), this.keepRatio(), this.format(), this.quality(), this.pageSize()]),
  );
  protected readonly shown = computed(() => this.results().filter((r) => r.key === this.settingsKey()));
  protected readonly dragging = signal(false);
  protected readonly multiple = computed(() => this.mode() === 'pdf');
  protected readonly lossy = computed(() => this.format() !== 'png');

  /** What the first photo hides, shown in "Remove metadata" so people see what they are removing. */
  protected readonly hidden = signal<{ state: 'idle' | 'reading' | 'done'; items: ExifItem[] }>({ state: 'idle', items: [] });
  private hiddenRun = 0;

  constructor() {
    const held = inject(FileHandoff).take('photo');
    if (held) this.add(held);
    inject(DestroyRef).onDestroy(() => this.clearResults());
    effect(() => {
      const file = this.mode() === 'strip' ? this.files()[0] : undefined;
      void this.readHidden(file);
    });
  }

  private async readHidden(file: File | undefined) {
    const run = ++this.hiddenRun;
    if (!file) { this.hidden.set({ state: 'idle', items: [] }); return; }
    this.hidden.set({ state: 'reading', items: [] });
    let items: ExifItem[] = [];
    try {
      // EXIF, XMP and IPTC sit in segments at the start of a JPEG; the first 1 MB covers them, even after a large color profile.
      items = readExif(await file.slice(0, 1048576).arrayBuffer()).items;
    } catch {
      items = [];
    }
    if (run === this.hiddenRun) this.hidden.set({ state: 'done', items });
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
    this.note.set(
      images.length < list.length
        ? list.length - images.length === 1
          ? this.i18n.t('{n} file was skipped because it is not an image.', { n: 1 })
          : this.i18n.t('{n} files were skipped because they are not an image.', { n: list.length - images.length })
        : null,
    );
    if (images.length === 0) return;
    this.clearResults();
    this.error.set(null);
    const all = this.multiple() ? [...this.files(), ...images] : [images[0]];
    if (all.length > MAX_FILES) this.note.set(this.i18n.t('Only the first {max} images are used.', { max: MAX_FILES }));
    this.files.set(all.slice(0, MAX_FILES));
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
    const id = ++this.runId;
    const mode = this.mode();
    const key = this.settingsKey();
    const outExt = mode === 'pdf' ? 'pdf' : EXT[this.outFormat(files[0])];
    this.busy.set(true);
    this.error.set(null);
    this.progress.set(null);
    this.clearResults();
    try {
      const out = { ...(mode === 'pdf' ? await this.makePdf(files) : await this.makeImage(files[0])), key };
      if (id !== this.runId || key !== this.settingsKey()) {
        URL.revokeObjectURL(out.url); // the settings changed while this was running
        return;
      }
      this.results.set([out]);
      const ext = (files[0].name.split('.').pop() ?? '').toLowerCase();
      void this.stats.record({
        tool: 'photo',
        converter: mode,
        inputExt: /^[a-z0-9]{1,8}$/.test(ext) ? ext : 'img',
        outputExt: outExt,
        sizeBytes: files.reduce((n, f) => n + f.size, 0),
      });
    } catch (e) {
      if (id === this.runId) this.error.set(e instanceof ToolError || e instanceof PhotoError ? e.message : 'Something went wrong.');
    } finally {
      if (id === this.runId) { this.busy.set(false); this.progress.set(null); }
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
        : limitPixels(d.width, d.height);
      const format = this.outFormat(file);
      const blob = await reencode(d.bitmap, size.width, size.height, format, resize ? this.quality() / 100 : 0.92);
      return {
        url: URL.createObjectURL(blob),
        name: fileName(file.name, resize ? 'resized' : 'clean', format),
        size: blob.size,
        key: '',
        detail: `${size.width} × ${size.height} · ${format.toUpperCase()} · ${formatBytes(file.size)} → ${formatBytes(blob.size)}`,
      };
    } finally {
      d.bitmap.close();
    }
  }

  private async makePdf(files: File[]): Promise<Result> {
    const blob = await imagesToPdf(files, this.pageSize(), (n) => this.progress.set(this.i18n.t('{n} of {total}', { n, total: files.length })));
    return {
      url: URL.createObjectURL(blob),
      name: `${baseName(files[0].name)}${files.length > 1 ? `-and-${files.length - 1}-more` : ''}.pdf`,
      size: blob.size,
      key: '',
      detail: `${this.i18n.t(files.length === 1 ? '{n} page' : '{n} pages', { n: files.length })} · ${formatBytes(blob.size)}`,
    };
  }
}
