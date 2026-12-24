import { copyText } from '../../core/platform/clipboard';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { SendTo } from '../../shared/send-to';
import { Handoff } from '../../core/handoff/handoff';
import { ResultOffer } from '../../core/extension/result-offer';
import { FileDrop } from '../../shared/file-drop';
import { FilePick } from '../../shared/file-pick';
import { checkReadable } from '../../core/files/text-file';
import { HashToolService } from './hash-tool.service';
import { CodecDirection, HASH_ALGORITHMS, HASH_MODES, HashAlgorithm, HashMode, parseJwt, ParsedJwt, transform, utf8 } from './hash-format';
import { I18n } from '../../core/i18n/i18n.service';
import { extensionOf } from '../../core/stats/known-ext';

@Component({
  selector: 'app-hash-page',
  imports: [FileDrop, FormsModule, SendTo],
  providers: [HashToolService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './hash-page.html',
  styleUrl: './hash-page.scss',
})
export class HashPage {
  private readonly tool = inject(HashToolService);
  private readonly handoff = inject(Handoff);
  protected readonly i18n = inject(I18n);

  protected readonly algorithms = HASH_ALGORITHMS;
  protected readonly mode = signal<HashMode>('hash');
  protected readonly direction = signal<CodecDirection>('encode');
  protected readonly text = signal('Hello, Morph');
  protected readonly file = signal<File | null>(null);
  protected readonly pick = new FilePick();
  protected readonly drop = viewChild.required(FileDrop);
  protected readonly hashes = signal<Record<HashAlgorithm, string> | null>(null);
  protected readonly converted = signal('');
  protected readonly jwt = signal<ParsedJwt | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly copied = signal<string | null>(null);

  protected readonly isHash = computed(() => this.mode() === 'hash');
  protected readonly isJwt = computed(() => this.mode() === 'jwt');
  protected readonly showDirection = computed(() => this.mode() === 'base64' || this.mode() === 'url');

  private seq = 0;

  constructor() {
    const h = this.handoff.take('hash');
    if (h) {
      // 'base64-decode' is what the extension's "Decode Base64" means: Base64 mode, decode direction.
      if (h.mode === 'base64-decode') { this.mode.set('base64'); this.direction.set('decode'); }
      else this.mode.set(HASH_MODES.includes(h.mode as HashMode) ? (h.mode as HashMode) : 'hash');
      this.text.set(h.text);
    }
    // Base64 and URL: the converted text; Hash: the SHA-256 of the text. The JWT view is a report, not a replacement.
    inject(ResultOffer).offer('hash', () => {
      if (this.error()) return '';
      switch (this.mode()) {
        case 'hash': return this.file() ? '' : (this.hashes()?.['SHA-256'] ?? '');
        case 'jwt': return '';
        default: return this.converted();
      }
    });
    effect(() => {
      const mode = this.mode();
      const direction = this.direction();
      const text = this.text();
      const file = this.file();
      void this.run(mode, direction, text, file);
    });
  }

  private async run(mode: HashMode, direction: CodecDirection, text: string, file: File | null) {
    const mine = ++this.seq;
    try {
      if (mode === 'hash') {
        const data = file ? await file.arrayBuffer() : utf8(text);
        const result = await this.tool.hashAll(data);
        if (mine !== this.seq) return;
        this.hashes.set(result);
      } else if (mode === 'jwt') {
        const parsed = parseJwt(text);
        if (mine !== this.seq) return;
        this.jwt.set(parsed);
      } else {
        const out = transform(mode, direction, text);
        if (mine !== this.seq) return;
        this.converted.set(out);
      }
      this.error.set(null);
    } catch (e) {
      if (mode === 'jwt') this.jwt.set(null);
      if (mine !== this.seq) return;
      this.error.set(e instanceof ToolError ? e.message : 'Something went wrong.');
      if (!(e instanceof ToolError)) this.tool.record(`${mode}`, 'txt', 0, e);
    }
  }

  protected setMode(m: HashMode) {
    this.mode.set(m);
    this.pick.reset();
    this.file.set(null);
    if (m === 'jwt' && !this.text().includes('.')) this.text.set('');
  }

  protected onFiles([first]: File[]) {
    void this.pick.open(first, checkReadable, (f) => this.file.set(f));
  }

  protected when(d: Date) {
    return Number.isNaN(d.getTime()) ? this.i18n.t('out of range') : d.toLocaleString();
  }

  protected clearFile() {
    this.pick.reset();
    this.file.set(null);
    this.drop().focus(); // the button that was pressed is gone
  }

  protected async copy(key: string, value: string) {
    await copyText(value);
    const f = this.file();
    this.tool.record(
      this.mode() === 'hash' ? key.toLowerCase() : this.mode() === 'jwt' ? 'jwt-decode' : `${this.mode()}-${this.direction()}`,
      f ? extensionOf(f.name) : 'txt',
      f ? f.size : utf8(this.text()).length,
    );
    this.copied.set(key);
    setTimeout(() => this.copied.set(null), 1500);
  }
}
