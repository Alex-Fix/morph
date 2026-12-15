import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18n } from '../i18n/i18n.service';
import { StatsService } from './stats.service';

/** Switch that lets the user turn anonymous usage statistics off (and back on). */
@Component({
  selector: 'app-stats-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="row">
      <span class="text">
        <span class="title">{{ i18n.t('Share anonymous usage statistics') }}</span>
        <span class="hint">{{ stats.enabled() ? i18n.t('On: helps us see which tools are used and where they fail.') : i18n.t('Off: nothing is sent and nothing is queued.') }}</span>
      </span>
      <input type="checkbox" role="switch" [checked]="stats.enabled()" (change)="onChange($event)" />
    </label>
  `,
  styles: `
    .row { display: flex; align-items: center; justify-content: space-between; gap: 16px; cursor: pointer; }
    .text { display: flex; flex-direction: column; gap: 2px; }
    .title { font-size: 15px; font-weight: 600; }
    .hint { font-size: 13px; color: var(--muted); }
    input { appearance: none; flex: none; width: 51px; height: 31px; border-radius: 99px; background: var(--switch-off); position: relative; cursor: pointer; margin: 0; }
    input::after { content: ''; position: absolute; top: 2px; left: 2px; width: 27px; height: 27px; border-radius: 50%; background: var(--surface); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3); }
    @media (prefers-reduced-motion: no-preference) { input { transition: background 0.15s; } input::after { transition: transform 0.15s; } }
    @media (forced-colors: active) { input { border: 2px solid ButtonText; } input:checked { background: Highlight; } input::after { background: ButtonText; } }
    input:checked { background: var(--ok); }
    input:checked::after { transform: translateX(20px); }
    input:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  `,
})
export class StatsToggle {
  protected readonly stats = inject(StatsService);
  protected readonly i18n = inject(I18n);
  protected onChange(ev: Event) {
    void this.stats.setEnabled((ev.target as HTMLInputElement).checked);
  }
}
