import { FullscreenToggle } from '../../shared/fullscreen';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { copyText } from '../../core/platform/clipboard';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { SvgToolService } from './svg-tool.service';
import { DEFAULT_SVG_OPTIONS, optimizeSvg, percentSaved, SvgOptions, SvgResult } from './svg-optimize';
import { FileHandoff } from '../../core/files/file-handoff';
import { I18n } from '../../core/i18n/i18n.service';

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Created with an editor -->
<svg xmlns="http://www.w3.org/2000/svg" width="120.000" height="120.000" viewBox="0 0 120 120">
  <metadata>editor data</metadata>
  <title>Blue circle with a check</title>
  <g id="layer1">
    <circle cx="60.000000" cy="60.000000" r="54.5000" fill="#0064d2"/>
    <path d="M34.123456 62.987654 L52.5 80.25 L88.765432 42.5" fill="none" stroke="#ffffff" stroke-width="8.000" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>
`;

const dataUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

@Component({
  selector: 'app-svg-page',
  imports: [FullscreenToggle, FormsModule],
  providers: [SvgToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './svg-page.html',
  styleUrls: ['../../shared/tool-page.scss', './svg-page.scss'],
})
export class SvgPage {
  private readonly tool = inject(SvgToolService);
  protected readonly i18n = inject(I18n);

  protected readonly input = signal(SAMPLE);
  protected readonly options = signal<SvgOptions>({ ...DEFAULT_SVG_OPTIONS });
  protected readonly copied = signal(false);
  protected readonly fileError = signal<string | null>(null);

  protected readonly outcome = computed<{ result: SvgResult | null; error: string | null }>(() => {
    try {
      return { result: optimizeSvg(this.input(), this.options()), error: null };
    } catch (e) {
      return { result: null, error: e instanceof ToolError ? e.message : 'Could not optimize this SVG.' };
    }
  });
  protected readonly result = computed(() => this.outcome().result);
  protected readonly error = computed(() => this.fileError() ?? this.outcome().error);
  protected readonly saved = computed(() => { const r = this.result(); return r ? percentSaved(r) : 0; });
  protected readonly beforeUrl = computed(() => (this.result() ? dataUrl(this.input()) : null));
  protected readonly afterUrl = computed(() => { const r = this.result(); return r ? dataUrl(r.text) : null; });

  protected set<K extends keyof SvgOptions>(key: K, value: SvgOptions[K]) {
    this.options.update((o) => ({ ...o, [key]: value }));
  }

  constructor() {
    const held = inject(FileHandoff).take('svg');
    if (held) void this.readFile(held[0]);
  }

  protected setPrecision(v: string) {
    this.set('precision', Number(v));
  }

  protected setInput(v: string) {
    this.fileError.set(null);
    this.input.set(v);
  }

  protected async openFile(ev: Event) {
    const el = ev.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (file) await this.readFile(file);
  }

  private async readFile(file: File) {
    if (file.size > 2 * 1024 * 1024) { this.fileError.set('This SVG is too large for this page (limit 2 MB).'); return; }
    try {
      this.setInput(await file.text());
    } catch {
      this.fileError.set('This file could not be read.');
    }
  }

  protected async copy() {
    const r = this.result();
    if (!r) return;
    await copyText(r.text);
    this.tool.recordSave(r.inputBytes);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }

  protected save() {
    const r = this.result();
    if (!r) return;
    const url = URL.createObjectURL(new Blob([r.text], { type: 'image/svg+xml' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'optimized.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.tool.recordSave(r.inputBytes);
  }

  protected kb(n: number): string {
    return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
  }
}
