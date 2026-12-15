import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18n } from '../i18n/i18n.service';
import { THEMES, ThemeChoice, ThemeService } from './theme.service';

/** Theme picker: a dropdown like the language picker. Auto follows the device. */
@Component({
  selector: 'app-theme-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="theme"><span>{{ i18n.t('Theme') }}</span>
      <select (change)="pick($event)">
        @for (t of themes; track t.id) { <option [value]="t.id" [selected]="t.id === theme.choice()">{{ i18n.t(t.label) }}</option> }
      </select>
    </label>
  `,
  styles: `
    .theme { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 10px; font-size: 14px; color: var(--text); }
    select { min-height: 36px; max-width: 60%; padding: 0 8px; border-radius: 8px; border: 1px solid var(--control-border); background: var(--surface); color: var(--text); font: inherit; font-size: 14px; }
    :host-context(.desk) label > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    :host-context(.desk) label { padding: 0; }
    :host-context(.desk) select { max-width: none; }
    select:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    @media (hover: none) and (pointer: coarse) { select { min-height: 44px; } }
  `,
})
export class ThemeSwitch {
  protected readonly theme = inject(ThemeService);
  protected readonly i18n = inject(I18n);
  protected readonly themes = THEMES;

  protected pick(ev: Event) {
    this.theme.set((ev.target as HTMLSelectElement).value as ThemeChoice);
  }
}
