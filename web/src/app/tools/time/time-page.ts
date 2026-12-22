import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { CronError, describe, nextRunsIn, parseCron } from './cron';
import { formatRunIn, formats, parseInstant, TimeError } from './time';
import { allZones, convertToZones, COMMON_ZONES, ZoneError, zonedToInstant } from './zones';

type Mode = 'time' | 'cron' | 'zones';

const pad = (n: number) => String(n).padStart(2, '0');
const nowLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

@Component({
  selector: 'app-time-page',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './time-page.html',
  styleUrl: '../../shared/tool-page.scss',
})
export class TimePage {
  private readonly stats = inject(StatsService);
  private readonly handoff = inject(Handoff);
  protected readonly i18n = inject(I18n);

  protected readonly mode = signal<Mode>('time');
  protected readonly input = signal(String(Math.floor(Date.now() / 1000)));
  protected readonly cron = signal('*/15 9-17 * * 1-5');
  protected readonly cronZone = signal(Intl.DateTimeFormat().resolvedOptions().timeZone);
  protected readonly copied = signal<string | null>(null);
  protected readonly zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  // time zones
  protected readonly zoneList = allZones().includes(this.zone) ? allZones() : [this.zone, ...allZones()];
  protected readonly zoneInput = signal(nowLocal());
  protected readonly zoneSource = signal(this.zone);
  protected readonly zoneTargets = signal<string[]>([...new Set([this.zone, ...COMMON_ZONES.slice(0, 5)])]);
  protected readonly zoneResult = computed(() => {
    try {
      const at = zonedToInstant(this.zoneInput(), this.zoneSource());
      return { rows: convertToZones(at.ms, this.zoneSource(), this.zoneTargets()), shifted: at.shifted, error: null as string | null };
    } catch (e) {
      return { rows: [], shifted: false, error: e instanceof ZoneError ? e.message : 'Something went wrong.' };
    }
  });
  protected readonly addable = computed(() => this.zoneList.filter((z) => !this.zoneTargets().includes(z)));

  protected addZone(z: string) {
    if (z && !this.zoneTargets().includes(z)) this.zoneTargets.update((l) => [...l, z]);
  }

  protected removeZone(z: string) {
    this.zoneTargets.update((l) => l.filter((x) => x !== z));
    // The button that had focus is gone, so keep keyboard users in place.
    setTimeout(() => document.getElementById('add-zone')?.focus());
  }

  protected zoneNow() {
    this.zoneInput.set(nowLocal());
    this.zoneSource.set(this.zone);
  }

  constructor() {
    // Text from the browser extension or another tool: a cron expression ('cron') or a timestamp or date.
    const h = this.handoff.take('time');
    if (h) {
      const t = h.text.trim().slice(0, 200);
      if (h.mode === 'cron') { this.mode.set('cron'); this.cron.set(t); } else { this.mode.set('time'); this.input.set(t); }
    }
  }

  protected readonly instant = computed(() => {
    try {
      const i = parseInstant(this.input());
      return { rows: formats(i.date), source: i.source, error: null as string | null };
    } catch (e) {
      return { rows: [], source: null, error: e instanceof TimeError ? e.message : 'Something went wrong.' };
    }
  });

  protected readonly schedule = computed(() => {
    try {
      const c = parseCron(this.cron());
      return { text: describe(c), runs: nextRunsIn(c, new Date(), 5, this.cronZone()).map((d) => ({ label: formatRunIn(d, this.cronZone()), iso: d.toISOString() })), error: null as string | null };
    } catch (e) {
      return { text: '', runs: [], error: e instanceof CronError ? e.message : 'Something went wrong.' };
    }
  });

  protected useNow() {
    this.input.set(String(Math.floor(Date.now() / 1000)));
  }

  protected async copy(key: string, value: string) {
    await copyText(value);
    this.copied.set(key);
    setTimeout(() => this.copied.set(null), 1500);
    void this.stats.record({ tool: 'time', converter: this.mode() === 'cron' ? 'cron' : this.mode() === 'zones' ? 'time-zones' : 'timestamp', inputExt: 'txt', sizeBytes: value.length });
  }
}
