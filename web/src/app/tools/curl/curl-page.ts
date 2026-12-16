import { FullscreenToggle } from '../../shared/fullscreen';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { CurlError, Req, SAMPLE, TARGETS, Target, checkReq, emptyReq, generate, parseCurl, parseHeaderLines } from './curl-convert';

type Mode = 'curl' | 'build';
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
const TARGET_NAMES: Record<Target, string> = { fetch: 'JavaScript (fetch)', axios: 'JavaScript (axios)', python: 'Python (requests)', httpie: 'HTTPie', go: 'Go (net/http)', curl: 'curl' };

/**
 * curl converter: paste a curl command to get the same request as fetch, axios, Python, HTTPie or Go code, or fill in a
 * request and get code (or a curl command). Only text is produced; nothing is ever sent.
 */
@Component({
  selector: 'app-curl-page',
  imports: [FullscreenToggle, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './curl-page.html',
  styleUrl: './curl-page.scss',
})
export class CurlPage {
  private readonly stats = inject(StatsService);
  protected readonly i18n = inject(I18n);
  protected readonly targets = TARGETS;
  protected readonly methods = METHODS;
  protected readonly targetName = (t: Target) => TARGET_NAMES[t];

  protected readonly mode = signal<Mode>('curl');
  protected readonly target = signal<Target>('fetch');
  protected readonly input = signal(SAMPLE);
  protected readonly method = signal<string>('GET');
  protected readonly url = signal('https://api.example.com/users');
  protected readonly headers = signal('Accept: application/json');
  protected readonly body = signal('');
  protected readonly user = signal('');
  protected readonly follow = signal(false);
  protected readonly copied = signal(false);

  protected readonly result = computed((): { code: string; notes: string[]; error: string | null } => {
    try {
      let req: Req;
      if (this.mode() === 'curl') {
        if (!this.input().trim()) return { code: '', notes: [], error: null };
        req = parseCurl(this.input());
      } else {
        req = { ...emptyReq(), method: this.method(), url: this.url().trim(), headers: parseHeaderLines(this.headers()), body: this.body() === '' ? null : this.body(), user: this.user() === '' ? null : this.user(), follow: this.follow() };
      }
      checkReq(req);
      return { code: generate(req, this.target()), notes: req.notes, error: null };
    } catch (e) {
      return { code: '', notes: [], error: e instanceof CurlError ? e.message : 'Could not convert that.' };
    }
  });

  protected setMode(m: Mode) {
    this.mode.set(m);
  }

  protected async copy() {
    await copyText(this.result().code);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'curl', converter: `${this.mode()}-${this.target()}`, inputExt: 'txt', sizeBytes: this.result().code.length });
  }
}
