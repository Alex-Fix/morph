import { FullscreenToggle } from '../../shared/fullscreen';
import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FileHandoff } from '../../core/files/file-handoff';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { DataUriError, Decoded, LARGE_URI, MAX_FILE, SNIPPETS, Snippet, encodedSize, extOfMime, parseDataUri, sniffImage, snippet, svgTextUri, toDataUri } from './datauri';
import { FileCheck, OVERTAKEN } from '../../core/files/file-check';
import { ANY_IMAGE, ImageProblem, ImageRule, checkImageFile, decodeProblem, firstImage, imageProblemText } from '../../core/files/image-check';
import { rejectedFileText } from '../../core/files/rejected-file';
import { FileDrop } from '../../shared/file-drop';
import { ResultArea, resultView } from '../../shared/result-view';

type Mode = 'encode' | 'decode';
interface OpenImage { name: string; size: number; mime: string; bytes: Uint8Array; text: string | null; dims: string }
/** The bytes say what an image is, not the name, so every file is let in and looked at. */
const RULE: ImageRule = { accepts: () => true, typeText: 'This does not look like an image that browsers can show.', maxBytes: MAX_FILE };
const SNIPPET_NAMES: Record<Snippet, string> = { uri: 'Data URI', html: 'HTML <img>', css: 'CSS background', base64: 'Base64 only' };

/**
 * Base64 images: turn an image file into a data URI (with HTML and CSS snippets), or paste a data URI or Base64 text
 * to see the picture and save it. Everything happens on this device.
 */
@Component({
  selector: 'app-datauri-page',
  imports: [FullscreenToggle, FileDrop, FormsModule, ResultArea],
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
  protected readonly copied = signal(false);

  // Image to data URI
  protected readonly file = signal<OpenImage | null>(null);
  protected readonly name = computed(() => { const f = this.file(); return f && (f.name || this.i18n.t('Pasted image')); });
  protected readonly detail = computed(() => { const f = this.file(); return f ? this.size(f.size) : ''; });
  protected readonly kind = signal<Snippet>('uri');
  protected readonly shortSvg = signal(true);
  /** Why the last chosen file was not opened. */
  protected readonly rejected = signal<string | null>(null);
  protected readonly check = new FileCheck();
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

  protected setMode(m: Mode) {
    this.mode.set(m);
    this.rejected.set(null);
  }

  protected setInput(v: string) {
    this.input.set(v);
    this.rejected.set(null);
    this.drop(this.decodedUrl());
    this.dims.set(null);
    const d = this.decoded().value;
    this.decodedUrl.set(d ? this.blobUrl(d.bytes, d.mime) : null);
  }

  protected onFiles(files: File[]) {
    // With several files the page stays at the line that says the others were left out; the result is only announced.
    void this.load(firstImage(files, ANY_IMAGE)!, files.length === 1);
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
    this.rejected.set(null);
    const next = await this.check.check(() => this.read(f), (r) => { if (typeof r !== 'string') this.drop(r.url); });
    if (next === OVERTAKEN) return;
    if (typeof next === 'string') {
      this.rejected.set(rejectedFileText(this.i18n, f.name, imageProblemText(this.i18n, next, RULE), this.mode() === 'encode' ? this.file()?.name : undefined));
      this.view.error();
      return;
    }
    this.mode.set('encode');
    this.drop(this.previewUrl());
    this.file.set(next.image);
    this.previewUrl.set(next.url);
    if (reveal) this.view.show();
    else this.view.announce();
  }

  /** Reads the file and tries it as a picture. Nothing on the page changes yet. */
  private async read(f: File): Promise<{ image: OpenImage; url: string } | ImageProblem> {
    const problem = checkImageFile(f, RULE);
    if (problem) return problem;
    let bytes: Uint8Array;
    try { bytes = new Uint8Array(await f.arrayBuffer()); } catch { return 'damaged'; }
    const mime = sniffImage(bytes);
    if (!mime) return 'type';
    const url = this.blobUrl(bytes, mime);
    const dims = await pictureSize(url);
    if (!dims) {
      this.drop(url);
      return decodeProblem(f);
    }
    return { image: { name: f.name, size: f.size, mime, bytes, text: mime === 'image/svg+xml' ? new TextDecoder().decode(bytes) : null, dims }, url };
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

/** The size of a picture as an <img> shows it, which also covers SVG and ICO. Null when the browser cannot show it. */
function pictureSize(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(`${img.naturalWidth} × ${img.naturalHeight}`);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
