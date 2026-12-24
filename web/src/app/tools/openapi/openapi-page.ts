import { FullscreenToggle } from '../../shared/fullscreen';
import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { FileDrop } from '../../shared/file-drop';
import { FilePick } from '../../shared/file-pick';
import { firstFile } from '../../core/files/first-file';
import { readTextFile } from '../../core/files/text-file';
import { METHODS, Method, OpenApiError, Operation, SAMPLE, Summary, filterOperations, parseSpec, summarize } from './openapi';

const MAX_FILE = 5_000_000;
const DEBOUNCE_MS = 300;
const PAGE = 100;
const METHOD_ORDER = METHODS;

/**
 * OpenAPI / Swagger viewer: paste or open a spec (JSON or YAML) and browse its endpoints, parameters, bodies, responses and
 * schemas. Only local references are followed; nothing is requested from the network.
 */
@Component({
  selector: 'app-openapi-page',
  imports: [FileDrop, FullscreenToggle, FormsModule, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './openapi-page.html',
  styleUrls: ['../../shared/tool-page.scss', './openapi-page.scss'],
})
export class OpenapiPage {
  protected readonly i18n = inject(I18n);
  protected readonly methods = METHOD_ORDER;
  protected readonly PAGE = PAGE;

  protected readonly input = signal(SAMPLE);
  private readonly applied = signal(SAMPLE);
  protected readonly view = signal<'endpoints' | 'schemas'>('endpoints');
  protected readonly query = signal('');
  protected readonly method = signal<Method | ''>('');
  protected readonly limit = signal(PAGE);
  protected readonly opened = signal<ReadonlySet<string>>(new Set());
  protected readonly copied = signal('');
  protected readonly pick = new FilePick();

  protected readonly parsed = computed((): { summary: Summary | null; error: string | null } => {
    const text = this.applied();
    if (!text.trim()) return { summary: null, error: null };
    try {
      return { summary: summarize(parseSpec(text)), error: null };
    } catch (e) {
      return { summary: null, error: e instanceof OpenApiError ? e.message : 'Could not read this document.' };
    }
  });
  protected readonly summary = computed(() => this.parsed().summary);
  /** The parser's detail stays as it is; the words around it are translated. */
  protected readonly errorText = computed(() => {
    const e = this.parsed().error;
    if (!e) return '';
    const m = /^Not valid (JSON|YAML): ([\s\S]*)$/.exec(e);
    return m ? this.i18n.t('Not valid {format}: {detail}', { format: m[1], detail: m[2] }) : this.i18n.t(e);
  });
  protected readonly filtered = computed(() => {
    const s = this.summary();
    return s ? filterOperations(s.operations, this.query(), this.method()) : [];
  });
  protected readonly shown = computed(() => this.filtered().slice(0, this.limit()));
  /** Operations grouped by their first tag, in the order the document lists the tags. */
  protected readonly groups = computed(() => {
    const s = this.summary();
    if (!s) return [];
    const order = new Map(s.tags.map((t, i) => [t.name, i]));
    const map = new Map<string, Operation[]>();
    for (const o of this.shown()) {
      const key = o.tags[0] ?? '';
      const list = map.get(key);
      if (list) list.push(o); else map.set(key, [o]);
    }
    return [...map.entries()]
      .map(([name, ops]) => ({ name, ops, description: s.tags.find((t) => t.name === name)?.description ?? '' }))
      .sort((a, b) => (order.get(a.name) ?? 1e9) - (order.get(b.name) ?? 1e9) || a.name.localeCompare(b.name));
  });

  constructor() {
    // Big documents take a moment to read; wait until typing stops.
    effect((onCleanup) => {
      const v = this.input();
      const wait = v.length < 20_000 ? 0 : DEBOUNCE_MS;
      const t = setTimeout(() => { this.applied.set(v); this.opened.set(new Set()); this.limit.set(PAGE); }, wait);
      onCleanup(() => clearTimeout(t));
    });
  }

  protected setInput(v: string) {
    this.pick.rejected.set(null);
    this.input.set(v);
  }

  protected onFiles(files: File[]) {
    void this.pick.open(firstFile(files, (f) => /\.(json|ya?ml|txt)$/i.test(f.name))!, (f) => readTextFile(f, MAX_FILE), (text) => this.setInput(text));
  }

  protected onToggle(id: string, ev: Event) {
    const open = (ev.target as HTMLDetailsElement).open;
    this.opened.update((s) => { const n = new Set(s); if (open) n.add(id); else n.delete(id); return n; });
  }

  protected async copy(key: string, text: string) {
    try { await copyText(text); } catch { return; }
    this.copied.set(key);
    setTimeout(() => this.copied.update((c) => (c === key ? '' : c)), 1500);
  }

  protected statusClass(status: string): string {
    return /^2/.test(status) ? 'ok' : /^[45]/.test(status) ? 'bad' : '';
  }
}
