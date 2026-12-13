import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { copyText } from '../../../core/platform/clipboard';
import { StatsService } from '../../../core/stats/stats.service';
import { CronError, describe, nextRuns, parseCron } from '../domain/cron';
import { formats, parseInstant, TimeError } from '../domain/time';

type Mode = 'time' | 'cron';

@Component({
  selector: 'app-time-page',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './time-page.html',
  styleUrl: '../../../shared/tool-page.scss',
})
export class TimePage {
  private readonly stats = inject(StatsService);

  protected readonly mode = signal<Mode>('time');
  protected readonly input = signal(String(Math.floor(Date.now() / 1000)));
  protected readonly cron = signal('*/15 9-17 * * 1-5');
  protected readonly utc = signal(false);
  protected readonly copied = signal<string | null>(null);
  protected readonly zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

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
      const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: this.utc() ? 'UTC' : undefined, weekday: 'short' });
      return { text: describe(c), runs: nextRuns(c, new Date(), 5, this.utc()).map((d) => ({ label: fmt.format(d), iso: d.toISOString() })), error: null as string | null };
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
    void this.stats.record({ tool: 'time', converter: this.mode() === 'cron' ? 'cron' : 'timestamp', inputExt: 'txt', sizeBytes: value.length });
  }
}
