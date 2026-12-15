import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { CronError, describe, nextRuns, parseCron } from '../time/cron';
import { CronSpec, Frequency, buildCron } from './cron-build';
import { JWT_ALGS, JwtAlg, JwtError, setClaim, signJwt, unixNow } from './jwt-build';
import { FIELD_TYPES, Field, FieldType, MAX_FIELDS, MAX_ROWS, MockError, MockFormat, generateRows, render } from './mock';

type Mode = 'jwt' | 'cron' | 'mock';

const PREVIEW_LINES = 60;

@Component({
  selector: 'app-gen-page',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gen-page.html',
  styleUrl: './gen-page.scss',
})
export class GenPage {
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private jwtSeq = 0;
  private downloadUrl: string | null = null;

  protected readonly modes: readonly { id: Mode; label: string }[] = [
    { id: 'jwt', label: 'JWT builder' }, { id: 'cron', label: 'Cron builder' }, { id: 'mock', label: 'Mock data' },
  ];
  protected readonly mode = signal<Mode>('jwt');
  protected readonly copied = signal(false);
  protected readonly algs = JWT_ALGS;
  protected readonly types = FIELD_TYPES;
  protected readonly maxRows = MAX_ROWS;
  protected readonly weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // JWT
  protected readonly alg = signal<JwtAlg>('HS256');
  protected readonly payload = signal('{\n  "sub": "1234567890",\n  "name": "Ada Lovelace"\n}');
  protected readonly secret = signal('');
  protected readonly jwt = signal<{ token: string; error: string | null }>({ token: '', error: null });

  // Cron
  protected readonly freq = signal<Frequency>('daily');
  protected readonly every = signal(15);
  protected readonly minute = signal(0);
  protected readonly hour = signal(9);
  protected readonly days = signal<number[]>([1, 2, 3, 4, 5]);
  protected readonly dayOfMonth = signal(1);
  protected readonly cron = computed(() => {
    const spec: CronSpec = { frequency: this.freq(), every: this.every(), minute: this.minute(), hour: this.hour(), days: this.days(), dayOfMonth: this.dayOfMonth() };
    try {
      const expr = buildCron(spec);
      const c = parseCron(expr);
      return { expr, text: describe(c), runs: nextRuns(c, new Date(), 5).map((d) => d.toLocaleString()), error: null as string | null };
    } catch (e) {
      return { expr: '', text: '', runs: [] as string[], error: e instanceof CronError ? e.message : 'Could not build that.' };
    }
  });

  // Mock data
  protected readonly fields = signal<Field[]>([
    { name: 'id', type: 'id' }, { name: 'name', type: 'fullName' }, { name: 'email', type: 'email' }, { name: 'age', type: 'int', min: 18, max: 65 },
  ]);
  protected readonly rowCount = signal(10);
  protected readonly seed = signal(1);
  protected readonly format = signal<MockFormat>('json');
  protected readonly table = signal('people');
  protected readonly formats: readonly { id: MockFormat; label: string }[] = [
    { id: 'json', label: 'JSON' }, { id: 'ndjson', label: 'JSON lines' }, { id: 'csv', label: 'CSV' }, { id: 'sql', label: 'SQL' },
  ];
  protected readonly mock = computed(() => {
    if (this.mode() !== 'mock') return { full: '', preview: '', lines: 0, error: null as string | null };
    try {
      const rows = generateRows(this.fields(), Number(this.rowCount()), Number(this.seed()) || 0);
      const full = render(rows, this.format(), this.table());
      const lines = full.split('\n');
      return { full, preview: lines.slice(0, PREVIEW_LINES).join('\n'), lines: lines.length, error: null as string | null };
    } catch (e) {
      return { full: '', preview: '', lines: 0, error: e instanceof MockError ? e.message : 'Could not generate that.' };
    }
  });
  protected readonly download = computed(() => {
    const full = this.mock().full;
    this.revoke();
    if (!full) return null;
    const f = this.format();
    const type = f === 'json' ? 'application/json' : f === 'csv' ? 'text/csv' : 'text/plain';
    this.downloadUrl = URL.createObjectURL(new Blob([full], { type: `${type};charset=utf-8` }));
    return { url: this.downloadUrl, name: `mock-data.${f === 'sql' ? 'sql' : f === 'ndjson' ? 'jsonl' : f}` };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.revoke());
    effect((onCleanup) => {
      const alg = this.alg(), payload = this.payload(), secret = this.secret();
      const id = ++this.jwtSeq;
      if (this.mode() !== 'jwt') return;
      if (secret === '') {
        this.jwt.set({ token: '', error: null });
        return;
      }
      void signJwt(payload, secret, alg).then(
        (token) => id === this.jwtSeq && this.jwt.set({ token, error: null }),
        (e) => id === this.jwtSeq && this.jwt.set({ token: '', error: e instanceof JwtError ? e.message : 'Could not sign that.' }),
      );
      onCleanup(() => void this.jwtSeq++);
    });
  }

  private revoke() {
    if (this.downloadUrl) URL.revokeObjectURL(this.downloadUrl);
    this.downloadUrl = null;
  }

  protected setMode(m: Mode) {
    this.mode.set(m);
    this.copied.set(false);
  }

  protected claim(name: 'iat' | 'exp' | 'nbf', offsetSeconds: number) {
    try {
      this.payload.set(setClaim(this.payload(), name, unixNow() + offsetSeconds));
    } catch (e) {
      this.jwt.set({ token: '', error: e instanceof JwtError ? e.message : 'Could not change the payload.' });
    }
  }

  protected toggleDay(d: number) {
    this.days.update((a) => (a.includes(d) ? a.filter((x) => x !== d) : [...a, d]));
  }

  protected num(v: unknown, fallback: number): number {
    const n = Number(v);
    return v === '' || v === null || Number.isNaN(n) ? fallback : n;
  }

  protected addField() {
    if (this.fields().length >= MAX_FIELDS) return;
    this.fields.update((f) => [...f, { name: `column${f.length + 1}`, type: 'word' }]);
  }

  protected removeField(i: number) {
    this.fields.update((f) => f.filter((_, k) => k !== i));
  }

  protected patch(i: number, p: Partial<Field>) {
    this.fields.update((f) => f.map((x, k) => (k === i ? { ...x, ...p } : x)));
  }

  protected setType(i: number, t: FieldType) {
    const defaults: Partial<Field> = t === 'int' || t === 'float' ? { min: 0, max: 100 } : t === 'date' ? { min: 2020, max: 2025 } : t === 'pick' ? { list: 'red\ngreen\nblue' } : {};
    this.fields.update((f) => f.map((x, k) => (k === i ? { name: x.name, type: t, ...defaults } : x)));
  }

  protected async copy(text: string, converter: string) {
    await copyText(text);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'gen', converter, inputExt: 'txt', sizeBytes: text.length });
  }
}
