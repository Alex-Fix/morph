import { FullscreenToggle } from '../../shared/fullscreen';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { Handoff } from '../../core/handoff/handoff';
import { SendTo } from '../../shared/send-to';
import { pascal } from './infer';
import { generate, Lang, LANGS, TypeOptions, TypesError, DEFAULT_OPTIONS } from './types';

@Component({
  selector: 'app-types-page',
  imports: [FullscreenToggle, FormsModule, SendTo],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './types-page.html',
  styleUrl: './types-page.scss',
})
export class TypesPage {
  protected readonly i18n = inject(I18n);
  /** Kept in code: a `<T>` inside a template string is read as a tag. */
  protected readonly listLabel = 'arrays instead of List<T>';
  private readonly stats = inject(StatsService);
  private readonly handoff = inject(Handoff);

  protected readonly langs = LANGS;
  protected readonly lang = signal<Lang>('ts');
  protected readonly root = signal('Root');
  protected readonly detect = signal(DEFAULT_OPTIONS.detect);
  protected readonly input = signal('{\n  "id": 1,\n  "name": "Ada",\n  "joined": "2024-05-01T10:00:00Z",\n  "tags": ["a", "b"],\n  "address": { "city": "London", "zip": null }\n}');
  protected readonly copied = signal(false);

  constructor() {
    const h = this.handoff.take('types');
    if (h) this.input.set(h.text);
  }

  // Per-language options.
  protected readonly tsStyle = signal<'interface' | 'type'>('interface');
  protected readonly tsReadonly = signal(false);
  protected readonly tsExport = signal(true);
  protected readonly tsMissing = signal<'optional' | 'nullable'>('optional');
  protected readonly csRecord = signal(false);
  protected readonly csLib = signal<'stj' | 'newtonsoft'>('stj');
  protected readonly csArray = signal(false);
  protected readonly csNullable = signal(true);
  protected readonly goPointers = signal(true);
  protected readonly pyStyle = signal<'dataclass' | 'typeddict' | 'pydantic'>('dataclass');
  protected readonly javaRecord = signal(true);

  protected readonly options = computed<TypeOptions>(() => ({
    lang: this.lang(),
    rootName: this.root(),
    detect: this.detect(),
    ts: { style: this.tsStyle(), readonly: this.tsReadonly(), exportKw: this.tsExport(), missing: this.tsMissing() },
    csharp: { record: this.csRecord(), lib: this.csLib(), array: this.csArray(), nullableRefs: this.csNullable() },
    go: { pointers: this.goPointers() },
    python: { style: this.pyStyle() },
    java: { record: this.javaRecord() },
  }));

  protected readonly info = computed(() => LANGS.find((l) => l.id === this.lang())!);
  protected readonly result = computed(() => {
    try {
      return { text: generate(this.input(), this.options()), error: null as string | null };
    } catch (e) {
      return { text: '', error: e instanceof TypesError ? e.message : 'Something went wrong.' };
    }
  });
  protected readonly fileName = computed(() => (this.lang() === 'java' ? `${pascal(this.root())}.java` : `types.${this.info().ext}`));

  /** Translates a generator message; the few that embed a number are matched back to a key with a placeholder. */
  protected errorText(e: string): string {
    let m = /^Input is too large \(limit (.+) characters\)\.$/.exec(e);
    if (m) return this.i18n.t('Input is too large (limit {n} characters).', { n: m[1] });
    m = /^An object has more than (\d+) fields\. This looks like a map, not a record type\.$/.exec(e);
    if (m) return this.i18n.t('An object has more than {n} fields. This looks like a map, not a record type.', { n: m[1] });
    m = /^The samples together have more than (\d+) different fields in one object\.$/.exec(e);
    if (m) return this.i18n.t('The samples together have more than {n} different fields in one object.', { n: m[1] });
    return this.i18n.t(e);
  }

  protected async copy() {
    await copyText(this.result().text);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    this.record('copy');
  }

  protected download() {
    const text = this.result().text;
    if (!text) return;
    const blob = new Blob([text], { type: this.lang() === 'jsonschema' ? 'application/json' : 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.fileName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.record('download');
  }

  /** Only the target language and the size of the sample are reported, never the JSON or the generated code. */
  private record(_how: 'copy' | 'download') {
    void this.stats.record({ tool: 'types', converter: `json-to-${this.lang()}`, inputExt: 'json', sizeBytes: this.input().length });
  }
}
