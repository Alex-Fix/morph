import { FullscreenToggle } from '../../shared/fullscreen';
import { copyText } from '../../core/platform/clipboard';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SendTo } from '../../shared/send-to';
import { I18n } from '../../core/i18n/i18n.service';
import { Handoff } from '../../core/handoff/handoff';
import { JsonToolService } from './json-tool.service';
import { JsonIndent, JsonMode } from './json-format';

const SAMPLE = '{"project":"morph","version":"0.1.0","tools":["json","csv"],"offline":true,"limits":{"maxFileMb":200,"workers":1}}';

@Component({
  selector: 'app-json-page',
  imports: [FullscreenToggle, FormsModule, SendTo],
  providers: [JsonToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './json-page.html',
  styleUrl: './json-page.scss',
})
export class JsonPage {
  private readonly tool = inject(JsonToolService);
  private readonly handoff = inject(Handoff);
  protected readonly i18n = inject(I18n);

  protected readonly input = signal(SAMPLE);
  protected readonly mode = signal<JsonMode>('pretty');
  protected readonly indent = signal<JsonIndent>(2);
  protected readonly output = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly sizes = signal<{ inB: number; outB: number; ms: number } | null>(null);
  protected readonly copied = signal(false);
  protected readonly valid = computed(() => this.error() === null);
  protected readonly errorText = computed(() => {
    const e = this.error() ?? '';
    const m = /^This is not valid JSON\. Check line (\d+), column (\d+)\.$/.exec(e);
    return m ? this.i18n.t('This is not valid JSON. Check line {line}, column {column}.', { line: m[1], column: m[2] }) : this.i18n.t(e);
  });

  constructor() {
    const h = this.handoff.take('json');
    if (h) this.input.set(h.text);
    effect(() => {
      const job = { text: this.input(), mode: this.mode(), indent: this.indent() };
      void this.process(job);
    });
  }

  private seq = 0;
  private async process(job: { text: string; mode: JsonMode; indent: JsonIndent }) {
    const mine = ++this.seq;
    const started = performance.now();
    try {
      const r = await this.tool.run(job);
      if (mine !== this.seq) return;
      this.output.set(r.text);
      this.error.set(null);
      this.sizes.set({ inB: r.inputBytes, outB: r.outputBytes, ms: Math.round(performance.now() - started) });
    } catch (e) {
      if (mine !== this.seq) return;
      this.error.set(e instanceof Error ? e.message : 'This is not valid JSON.');
    }
  }

  protected setIndent(v: string) {
    this.indent.set(v === 'tab' ? 'tab' : (Number(v) as 2 | 4));
  }

  protected async openFile(ev: Event) {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (file) this.input.set(await file.text());
  }

  protected async copy() {
    await copyText(this.output());
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }

  protected save() {
    const url = URL.createObjectURL(new Blob([this.output()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = this.mode() === 'minify' ? 'data.min.json' : 'data.json';
    a.click();
    URL.revokeObjectURL(url);
  }
}
