import { ChangeDetectionStrategy, Component, DestroyRef, DOCUMENT, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import {
  DEFAULT_OPTIONS, MAX_OFFSET, MAX_PERIOD, MIN_PERIOD, TOTP_ALGORITHMS, TOTP_DIGITS, TotpAlgorithm, TotpError, base32Decode, buildOtpauth,
  checkOptions, codeKey, codesAt, counterAt, groupCode, isOtpauth, maskOtpauth, msLeft, parseOtpauth, randomSecret, tryCopy,
} from './totp';

const RING = 2 * Math.PI * 28;

/**
 * One-time code generator. The secret lives only in this component's signals: it is never written to
 * storage or the address, never sent anywhere and never put in a message. It is wiped on Clear and on destroy.
 */
@Component({
  selector: 'app-totp-panel',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './totp-panel.html',
  styleUrls: ['../../shared/tool-page.scss', './totp-panel.scss'],
})
export class TotpPanel {
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly doc = inject(DOCUMENT);

  protected readonly algorithms = TOTP_ALGORITHMS;
  protected readonly digitChoices = TOTP_DIGITS;
  protected readonly minPeriod = MIN_PERIOD;
  protected readonly maxPeriod = MAX_PERIOD;
  protected readonly maxOffset = MAX_OFFSET;
  protected readonly ring = RING;

  protected readonly secret = signal('');
  protected readonly show = signal(false);
  protected readonly algorithm = signal<TotpAlgorithm>(DEFAULT_OPTIONS.algorithm);
  protected readonly digits = signal(DEFAULT_OPTIONS.digits);
  protected readonly period = signal<number>(DEFAULT_OPTIONS.period);
  protected readonly offset = signal(0);
  protected readonly issuer = signal('');
  protected readonly account = signal('');
  protected readonly generated = signal(false);
  protected readonly copied = signal<'code' | 'link' | null>(null);
  protected readonly copyFailed = signal(false);
  private readonly now = signal(Date.now());
  private readonly codes = signal<{ key: string; current: string; next: string } | null>(null);
  private seq = 0;
  private timer?: ReturnType<typeof setInterval>;
  private copyTimer?: ReturnType<typeof setTimeout>;

  /** Error text is generic English, never built from the secret. */
  protected readonly key = computed<{ bytes: Uint8Array | null; error: string | null }>(() => {
    const s = this.secret();
    if (s.trim() === '') return { bytes: null, error: null };
    try {
      if (isOtpauth(s)) parseOtpauth(s); // only used to explain what is wrong; accepted links are converted on input
      return { bytes: base32Decode(s), error: null };
    } catch (e) {
      return { bytes: null, error: e instanceof TotpError ? e.message : 'Something went wrong.' };
    }
  });
  protected readonly optionError = computed(() => {
    try {
      checkOptions({ algorithm: this.algorithm(), digits: this.digits(), period: this.period() });
      return this.offsetValid() ? null : 'The time offset must be a whole number of seconds between -86400 and 86400.';
    } catch (e) {
      return e instanceof TotpError ? e.message : 'Something went wrong.';
    }
  });
  private readonly offsetValid = computed(() => Number.isInteger(this.offset()) && Math.abs(this.offset()) <= MAX_OFFSET);
  private readonly step = computed(() => (this.optionError() ? -1 : counterAt(this.now(), this.offset(), this.period())));
  protected readonly leftMs = computed(() => (this.optionError() ? 0 : msLeft(this.now(), this.offset(), this.period())));
  protected readonly secondsLeft = computed(() => Math.ceil(this.leftMs() / 1000));
  protected readonly dash = computed(() => RING * (1 - this.leftMs() / (this.period() * 1000)));
  protected readonly urgent = computed(() => this.secondsLeft() <= 5);
  protected readonly ready = computed(() => this.key().bytes !== null && this.optionError() === null);
  /** Identifies the inputs the shown codes must belong to. */
  private readonly inputKey = computed(() =>
    codeKey(this.secret(), { algorithm: this.algorithm(), digits: this.digits(), period: this.period() }, this.step(), this.offset()));
  private readonly freshCodes = computed(() => {
    const c = this.codes();
    return this.ready() && c && c.key === this.inputKey() ? c : null;
  });
  protected readonly current = computed(() => this.freshCodes()?.current ?? '');
  protected readonly next = computed(() => this.freshCodes()?.next ?? '');
  protected readonly link = computed(() => {
    const k = this.key().bytes;
    if (!this.generated() || !k || this.optionError()) return '';
    return buildOtpauth({ secret: this.secret(), issuer: this.issuer(), account: this.account(), algorithm: this.algorithm(), digits: this.digits(), period: this.period() });
  });
  /** What the page shows: the real link only while Show is on. */
  protected readonly linkShown = computed(() => (this.show() ? this.link() : maskOtpauth(this.link())));
  protected readonly label = computed(() => [this.issuer(), this.account()].filter(Boolean).join(' · '));

  constructor() {
    const onVisibility = () => (this.doc.hidden ? this.stop() : this.start());
    this.doc.addEventListener('visibilitychange', onVisibility);
    this.start();
    inject(DestroyRef).onDestroy(() => {
      this.doc.removeEventListener('visibilitychange', onVisibility);
      this.stop();
      clearTimeout(this.copyTimer);
      this.seq++;
      this.wipe();
    });

    // Recompute the two codes only when the time step, the secret or an option changes.
    effect(() => {
      const bytes = this.key().bytes;
      const alg = this.algorithm(), digits = this.digits(), period = this.period(), offset = this.offset();
      const step = this.step();
      const id = ++this.seq;
      const key = this.inputKey();
      if (!bytes || step < 0) {
        this.codes.set(null);
        return;
      }
      void codesAt(bytes, step * period * 1000 - offset * 1000, offset, { algorithm: alg, digits, period })
        .then((c) => { if (id === this.seq) this.codes.set({ key, ...c }); })
        .catch(() => { if (id === this.seq) this.codes.set(null); });
    });
  }

  private start() {
    if (this.timer !== undefined) return;
    this.now.set(Date.now());
    this.timer = setInterval(() => this.now.set(Date.now()), 250);
  }

  private stop() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  private wipe() {
    this.secret.set('');
    this.codes.set(null);
    this.issuer.set('');
    this.account.set('');
    this.generated.set(false);
    this.show.set(false);
  }

  protected setSecret(v: string) {
    this.generated.set(false);
    if (isOtpauth(v)) {
      try {
        const i = parseOtpauth(v);
        this.secret.set(i.secret);
        this.issuer.set(i.issuer);
        this.account.set(i.account);
        this.algorithm.set(i.algorithm);
        this.digits.set(i.digits);
        this.period.set(i.period);
        return;
      } catch {
        /* keep the text; key() explains what is wrong */
      }
    }
    this.secret.set(v);
  }

  protected setPeriod(v: number | string | null) {
    this.period.set(v === null || v === '' ? NaN : Number(v));
  }

  protected setOffset(v: number | string | null) {
    this.offset.set(v === null || v === '' ? 0 : Number(v));
  }

  protected generate() {
    this.secret.set(randomSecret());
    this.generated.set(true);
    this.show.set(true);
    if (!this.account()) this.account.set('account');
  }

  protected clear() {
    this.wipe();
    this.algorithm.set(DEFAULT_OPTIONS.algorithm);
    this.digits.set(DEFAULT_OPTIONS.digits);
    this.period.set(DEFAULT_OPTIONS.period);
    this.offset.set(0);
    this.copied.set(null);
    this.copyFailed.set(false);
  }

  protected shown(code: string): string {
    return code ? groupCode(code) : '';
  }

  protected async copy(what: 'code' | 'link') {
    const value = what === 'code' ? this.current() : this.link();
    if (!value) return;
    this.copyFailed.set(false);
    if (!(await tryCopy(() => copyText(value)))) {
      this.copied.set(null);
      this.copyFailed.set(true);
      return;
    }
    this.copied.set(what);
    clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => this.copied.set(null), 1500);
    void this.stats.record({ tool: 'crypto', converter: 'totp', inputExt: 'txt', sizeBytes: 0 });
  }
}
