import { FullscreenToggle } from '../../shared/fullscreen';
import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FileHandoff } from '../../core/files/file-handoff';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { DataUriError, Decoded, LARGE_URI, MAX_FILE, SNIPPETS, Snippet, encodedSize, extOfMime, parseDataUri, sniffImage, snippet, svgTextUri, toDataUri } from './datauri';
import { ResultArea, resultView } from '../../shared/result-view';

type Mode = 'encode' | 'decode';
const SNIPPET_NAMES: Record<Snippet, string> = { uri: 'Data URI', html: 'HTML <img>', css: 'CSS background', base64: 'Base64 only' };

/**
 * Base64 images: turn an image file into a data URI (with HTML and CSS snippets), or paste a data URI or Base64 text
 * to see the picture and save it. Everything happens on this device.
 */
@Component({
  selector: 'app-datauri-page',
  imports: [FullscreenToggle, FormsModule, ResultArea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './datauri-page.html',
  styleUrl: './datauri-page.scss',
})
export class DatauriPage {
  private readonly resultArea = viewChild(ResultArea);
  private readonly view = resultView(this.resultArea);
  private readonly stats = inject(StatsService);
  protected readonly i18n = inject(I18n);
  protected readonly snippets = SNIPPETS;
  protected readonly snippetName = (k: Snippet) => SNIPPET_NAMES[k];
  protected readonly large = LARGE_URI;

  protected readonly mode = signal<Mode>('encode');
  protected readonly dragging = signal(false);
  protected readonly copied = signal(false);

  // Image to data URI
  protected readonly file = signal<{ name: string; size: number; mime: string; bytes: Uint8Array; text: string | null } | null>(null);
  protected readonly kind = signal<Snippet>('uri');
  protected readonly shortSvg = signal(true);
  protected readonly encodeError = signal<string | null>(null);
  private readonly base64Uri = computed(() => { const f = this.file(); return f ? toDataUri(f.mime, f.bytes) : ''; });
  protected readonly encoded = computed(() => {
    const f = this.file();
    if (!f) return '';
    const uri = f.mime === 'image/svg+xml' && f.text !== null && this.shortSvg() ? svgTextUri(f.text) : this.base64Uri();
    return snippet(this.kind(), uri);
  });
  protected readonly previewUrl = signal<string | null>(null);

  // Data URI to image
  protected readonly input = signal('');
  protected readonly decoded = computed((): { value: Decoded | null; error: string | null } => {
    const t = this.input();
    if (!t.trim()) return { value: null, error: null };
    try { return { value: parseDataUri(t), error: null }; } catch (e) { return { value: null, error: e instanceof DataUriError ? e.message : 'Could not read that.' }; }
  });
  protected readonly decodedUrl = signal<string | null>(null);
  protected readonly dims = signal<string | null>(null);

  private urls: string[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.urls.forEach((u) => URL.revokeObjectURL(u)));
    const held = inject(FileHandoff).take('datauri');
    if (held) void this.load(held[0], false);
    const h = inject(Handoff).take('datauri');
    if (h) { this.mode.set('decode'); this.setInput(h.text); }
  }

  private blobUrl(bytes: Uint8Array, mime: string): string {
    // A picture that is an SVG gets a data: address: opened on its own, a blob: one would run the SVG's scripts in this site's origin.
    if (mime === 'image/svg+xml') return toDataUri(mime, bytes);
    const u = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
    this.urls.push(u);
    return u;
  }

  private drop(u: string | null) {
    if (u) { URL.revokeObjectURL(u); this.urls = this.urls.filter((x) => x !== u); }
  }

  protected setMode(m: Mode) { this.mode.set(m); }

  protected setInput(v: string) {
    this.input.set(v);
    this.drop(this.decodedUrl());
    this.dims.set(null);
    const d = this.decoded().value;
    this.decodedUrl.set(d ? this.blobUrl(d.bytes, d.mime) : null);
  }

  protected onPick(ev: Event) {
    const el = ev.target as HTMLInputElement;
    const f = el.files?.[0];
    el.value = '';
    if (f) void this.load(f);
  }

  protected onDrop(ev: DragEvent) {
    ev.preventDefault();
    this.dragging.set(false);
    const f = ev.dataTransfer?.files?.[0];
    if (f) void this.load(f);
  }

  /** Pasting an image anywhere on the page (not into a text box) loads it. */
  @HostListener('document:paste', ['$event'])
  protected onPaste(ev: ClipboardEvent) {
    if (this.mode() !== 'encode') return;
    const f = Array.from(ev.clipboardData?.files ?? []).find((x) => x.type.startsWith('image/'));
    if (f) { ev.preventDefault(); void this.load(f); }
  }

  /** `reveal` is false for an image that came with the page: nothing was pressed here, so the focus stays. */
  private async load(f: File, reveal = true) {
    this.view.start();
    this.encodeError.set(null);
    if (f.size > MAX_FILE) { this.clear(); this.encodeError.set('This image is too large for this page (limit 5 MB).'); this.view.error(); return; }
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const mime = sniffImage(bytes);
      if (!mime) { this.clear(); this.encodeError.set('This does not look like an image that browsers can show.'); this.view.error(); return; }
      this.drop(this.previewUrl());
      this.file.set({ name: f.name, size: f.size, mime, bytes, text: mime === 'image/svg+xml' ? new TextDecoder().decode(bytes) : null });
      this.previewUrl.set(this.blobUrl(bytes, mime));
      this.mode.set('encode');
      if (reveal) this.view.show();
      else this.view.announce();
    } catch {
      this.encodeError.set('This file could not be read.');
      this.view.error();
    }
  }

  private clear() {
    this.drop(this.previewUrl());
    this.previewUrl.set(null);
    this.file.set(null);
    this.dims.set(null);
  }

  protected size(n: number): string {
    return n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
  }

  protected readonly encodedBytes = (f: { size: number }) => encodedSize(f.size);

  protected onLoad(ev: Event) {
    const i = ev.target as HTMLImageElement;
    this.dims.set(`${i.naturalWidth} × ${i.naturalHeight}`);
  }

  protected async copy() {
    await copyText(this.encoded());
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    const f = this.file();
    if (f) void this.stats.record({ tool: 'datauri', converter: `to-${this.kind()}`, inputExt: extOfMime(f.mime), sizeBytes: f.size });
  }

  protected save() {
    const d = this.decoded().value;
    const url = this.decodedUrl();
    if (!d || !url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `image.${d.ext}`;
    a.click();
    void this.stats.record({ tool: 'datauri', converter: 'from-uri', inputExt: d.ext, sizeBytes: d.bytes.length });
  }
}
