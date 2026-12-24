import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { FileDrop } from '../../shared/file-drop';
import { FilePick } from '../../shared/file-pick';
import { checkReadable } from '../../core/files/text-file';
import { toHex } from '../hash/hash-format';
import { CertError, CertInfo, fingerprint, parseCertificate } from './cert';
import { ChecksumError, algorithmFor, cleanExpected, sameHex } from './checksum';
import { SealError, decryptText, encryptText } from './seal';
import { TotpPanel } from './totp-panel';

type Mode = 'checksum' | 'encrypt' | 'cert' | 'totp';

@Component({
  selector: 'app-crypto-page',
  imports: [FileDrop, FormsModule, TotpPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './crypto-page.html',
  styleUrl: '../../shared/tool-page.scss',
  styles: '.file-head > span { margin-right: auto; } .file { overflow-wrap: anywhere; }',
})
export class CryptoPage {
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private checkSeq = 0;
  private sealSeq = 0;

  protected readonly modes: readonly { id: Mode; label: string }[] = [
    { id: 'checksum', label: 'Checksum check' },
    { id: 'encrypt', label: 'Encrypt text' },
    { id: 'cert', label: 'Certificate viewer' },
    { id: 'totp', label: 'One-time codes (2FA)' },
  ];
  protected readonly mode = signal<Mode>('checksum');
  protected readonly copied = signal(false);

  // checksum
  protected readonly file = signal<File | null>(null);
  protected readonly pick = new FilePick();
  private readonly drop = viewChild(FileDrop);
  protected readonly text = signal('');
  protected readonly expected = signal('');
  protected readonly check = signal<{ state: 'idle' | 'working' | 'match' | 'mismatch' | 'error'; message: string; actual?: string; algorithm?: string }>({ state: 'idle', message: '' });

  // encrypt
  protected readonly direction = signal<'encrypt' | 'decrypt'>('encrypt');
  protected readonly secret = signal('');
  protected readonly password = signal('');
  protected readonly sealed = signal<{ text: string; error: string | null; busy: boolean }>({ text: '', error: null, busy: false });
  private sealTimer?: ReturnType<typeof setTimeout>;

  // certificate
  protected readonly pem = signal('');
  protected readonly certInfo = signal<{ info: CertInfo | null; fingerprint: string; error: string | null }>({ info: null, fingerprint: '', error: null });
  protected readonly certRows = computed(() => {
    const i = this.certInfo().info;
    if (!i) return [];
    const t = (k: string) => this.i18n.t(k);
    const rows: [string, string][] = [[t('Type'), i.kind === 'certificate' ? t('Certificate') : i.kind === 'certificate request' ? t('Certificate request') : t('Public key')]];
    if (i.subject) rows.push([t('Subject'), i.subject]);
    if (i.issuer) rows.push([t('Issuer'), i.issuer]);
    if (i.notBefore && i.notAfter) {
      rows.push([t('Valid from'), i.notBefore.toUTCString()], [t('Valid until'), i.notAfter.toUTCString()]);
      const now = Date.now();
      rows.push([t('Status'), now < i.notBefore.getTime() ? t('Not valid yet') : now > i.notAfter.getTime() ? t('Expired') : t('Currently valid')]);
    }
    rows.push([t('Public key'), i.keyDetail ? `${i.keyAlgorithm} (${i.keyDetail})` : i.keyAlgorithm]);
    if (i.signature) rows.push([t('Signature'), i.signature]);
    if (i.serial) rows.push([t('Serial number'), i.serial]);
    if (i.version) rows.push([t('Version'), `v${i.version}`]);
    if (i.isCa !== undefined) rows.push([t('Certificate authority'), i.isCa ? t('Yes') : t('No')]);
    if (i.alternativeNames.length) rows.push([t('Alternative names'), i.alternativeNames.join('\n')]);
    if (this.certInfo().fingerprint) rows.push([t('SHA-256 fingerprint'), this.certInfo().fingerprint]);
    return rows;
  });

  constructor() {
    effect(() => {
      void this.runChecksum(this.file(), this.text(), this.expected());
    });
    effect((onCleanup) => {
      const dir = this.direction(), secret = this.secret(), pw = this.password();
      const id = ++this.sealSeq; // also invalidates a derivation that is still running
      if (secret === '' || pw === '') {
        this.sealed.set({ text: '', error: null, busy: false });
        return;
      }
      // Key derivation is slow on purpose, so wait until typing pauses.
      this.sealed.update((s) => ({ ...s, busy: true }));
      const t = setTimeout(async () => {
        try {
          const out = dir === 'encrypt' ? await encryptText(secret, pw) : await decryptText(secret.trim(), pw);
          if (id === this.sealSeq) this.sealed.set({ text: out, error: null, busy: false });
        } catch (e) {
          if (id === this.sealSeq) this.sealed.set({ text: '', error: e instanceof SealError ? e.message : 'Something went wrong.', busy: false });
        }
      }, 400);
      onCleanup(() => clearTimeout(t));
    });
    effect(() => {
      void this.runCert(this.pem());
    });
  }

  protected setMode(m: Mode) {
    this.pick.reset();
    this.mode.set(m);
    this.copied.set(false);
  }

  protected onFiles([first]: File[]) {
    void this.pick.open(first, checkReadable, (f) => this.file.set(f));
  }

  protected clearFile() {
    this.pick.reset();
    this.file.set(null);
    this.drop()?.focus(); // the button that was pressed is gone
  }

  protected setDirection(d: 'encrypt' | 'decrypt') {
    if (d === this.direction()) return;
    const s = this.sealed();
    this.direction.set(d);
    // The result of one direction is the input of the other, but never replace typing with nothing.
    this.secret.set(s.text && !s.error && !s.busy ? s.text : '');
  }

  private async runChecksum(file: File | null, text: string, expected: string) {
    const id = ++this.checkSeq;
    if (expected.trim() === '' || (!file && text === '')) {
      this.check.set({ state: 'idle', message: '' });
      return;
    }
    try {
      const want = cleanExpected(expected);
      const alg = algorithmFor(want);
      if (!globalThis.crypto?.subtle) throw new ChecksumError('Checksums need a secure connection. Open Morph over https (or on localhost) and try again.');
      this.check.set({ state: 'working', message: 'Working…' });
      const data = file ? await file.arrayBuffer() : new TextEncoder().encode(text);
      const got = toHex(new Uint8Array(await crypto.subtle.digest(alg, data)));
      if (id !== this.checkSeq) return;
      this.check.set(sameHex(got, want) ? { state: 'match', message: 'The checksums match.', actual: got, algorithm: alg } : { state: 'mismatch', message: 'The checksums do NOT match. Do not trust this file.', actual: got, algorithm: alg });
    } catch (e) {
      if (id === this.checkSeq) this.check.set({ state: 'error', message: e instanceof ChecksumError ? e.message : 'Something went wrong.' });
    }
  }

  private async runCert(pem: string) {
    if (pem.trim() === '') {
      this.certInfo.set({ info: null, fingerprint: '', error: null });
      return;
    }
    try {
      const info = parseCertificate(pem);
      this.certInfo.set({ info, fingerprint: '', error: null });
      if (info.kind !== 'public key') {
        const fp = await fingerprint(info.der).catch(() => '');
        if (this.certInfo().info === info) this.certInfo.update((s) => ({ ...s, fingerprint: fp }));
      }
    } catch (e) {
      this.certInfo.set({ info: null, fingerprint: '', error: e instanceof CertError ? e.message : 'Something went wrong.' });
    }
  }

  protected async copy(value: string) {
    await copyText(value);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'crypto', converter: this.mode() === 'encrypt' ? this.direction() : this.mode(), inputExt: 'txt', sizeBytes: 0 });
  }
}
