import { FullscreenToggle } from '../../shared/fullscreen';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { DataError, DataFormat, DataOptions, DEFAULT_OPTIONS, FILE_EXT, FORMATS, FORMAT_LABEL, convertData, detectFormat } from './data-convert';

/** Texts this long are converted after a short pause instead of on every keystroke. */
const LARGE = 50_000;
const SAMPLE = '{\n  "name": "Morph",\n  "private": true,\n  "tools": [\n    { "id": "json", "group": "Data" },\n    { "id": "yaml", "group": "Developer" }\n  ]\n}';

/** Messages that end in a library's own wording: the start is translated, the detail stays as it is. */
const PREFIXED: readonly { re: RegExp; key: string }[] = [
  { re: /^Not valid (?<format>JSON|YAML|TOML|XML): (?<detail>.*)$/s, key: 'Not valid {format}: {detail}' },
  { re: /^Could not write (?<format>TOML|XML): (?<detail>.*)$/s, key: 'Could not write {format}: {detail}' },
  { re: /^Could not convert: (?<detail>.*)$/s, key: 'Could not convert: {detail}' },
];

@Component({
  selector: 'app-data-page',
  imports: [FullscreenToggle, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './data-page.html',
  styleUrl: './data-page.scss',
})
export class DataPage {
  private readonly stats = inject(StatsService);
  private readonly handoff = inject(Handoff);
  protected readonly i18n = inject(I18n);

  protected readonly formats = FORMATS;
  protected readonly label = FORMAT_LABEL;
  protected readonly from = signal<DataFormat>('json');
  protected readonly to = signal<DataFormat>('yaml');
  protected readonly input = signal(SAMPLE);
  /** The text being converted: follows the input at once, or after a pause when the text is large and converting is slow. */
  private readonly applied = signal(SAMPLE);
  private pending: ReturnType<typeof setTimeout> | undefined;
  protected readonly copied = signal(false);
  protected readonly indent = signal<DataOptions['indent']>(DEFAULT_OPTIONS.indent);
  protected readonly types = signal(DEFAULT_OPTIONS.types);
  protected readonly header = signal(DEFAULT_OPTIONS.header);
  protected readonly delimiter = signal<DataOptions['delimiter']>(DEFAULT_OPTIONS.delimiter);
  protected readonly root = signal(DEFAULT_OPTIONS.root);
  protected readonly attributes = signal(DEFAULT_OPTIONS.attributes);

  constructor() {
    const h = this.handoff.take('data');
    if (h) {
      this.input.set(h.text);
      this.applied.set(h.text);
      const guess = detectFormat(h.text);
      if (guess) this.setFrom(guess);
    }
  }

  protected readonly options = computed<DataOptions>(() => ({
    indent: this.indent(), types: this.types(), header: this.header(), delimiter: this.delimiter(), root: this.root(), attributes: this.attributes(),
  }));

  protected readonly result = computed(() => {
    const text = this.applied();
    if (!text.trim()) return { text: '', error: null as string | null };
    try {
      return { text: convertData(this.from(), this.to(), text, this.options()), error: null as string | null };
    } catch (e) {
      return { text: '', error: e instanceof DataError ? e.message : 'Could not convert that.' };
    }
  });

  protected readonly errorText = computed(() => {
    const e = this.result().error;
    if (!e) return '';
    for (const { re, key } of PREFIXED) {
      const g = re.exec(e)?.groups;
      if (g) return this.i18n.t(key, g);
    }
    return this.i18n.t(e);
  });

  protected readonly usesXml = computed(() => this.from() === 'xml' || this.to() === 'xml');
  protected readonly usesCsv = computed(() => this.from() === 'csv' || this.to() === 'csv');
  protected readonly usesTypes = computed(() => this.from() === 'csv' || this.from() === 'xml');
  protected readonly usesIndent = computed(() => this.to() !== 'csv' && this.to() !== 'toml');
  protected readonly canDetect = computed(() => { const g = detectFormat(this.input()); return !!g && g !== this.from(); });

  protected onInput(text: string) {
    this.input.set(text);
    clearTimeout(this.pending);
    if (text.length < LARGE) this.applied.set(text);
    else this.pending = setTimeout(() => this.applied.set(text), 400);
  }

  protected setFrom(f: DataFormat) {
    if (f === this.to()) this.to.set(this.from());
    this.from.set(f);
    this.fitIndent();
  }

  protected setTo(f: DataFormat) {
    if (f === this.from()) this.from.set(this.to());
    this.to.set(f);
    this.fitIndent();
  }

  /** YAML cannot be indented with tabs. */
  private fitIndent() {
    if (this.to() === 'yaml' && this.indent() === 0) this.indent.set(2);
  }

  protected detect() {
    const g = detectFormat(this.input());
    if (g) this.setFrom(g);
  }

  /** Flip the direction and carry the result over as the new input. */
  protected swap() {
    const r = this.result();
    const f = this.from();
    this.from.set(this.to());
    this.to.set(f);
    this.fitIndent();
    if (r.text) { this.input.set(r.text); this.applied.set(r.text); }
  }

  protected setIndent(v: string) {
    this.indent.set(v === '4' ? 4 : v === '0' ? 0 : 2);
  }

  protected setDelimiter(v: string) {
    this.delimiter.set(v === ';' || v === '\t' || v === '|' ? v : ',');
  }

  protected async copy() {
    await copyText(this.result().text);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    this.record();
  }

  protected save() {
    const url = URL.createObjectURL(new Blob([this.result().text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `data.${FILE_EXT[this.to()]}`;
    a.click();
    URL.revokeObjectURL(url);
    this.record();
  }

  private record() {
    void this.stats.record({ tool: 'data', converter: `${this.from()}-to-${this.to()}`, inputExt: FILE_EXT[this.from()], sizeBytes: this.input().length });
  }
}
