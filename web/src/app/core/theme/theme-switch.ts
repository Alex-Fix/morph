import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { I18n } from '../i18n/i18n.service';
import { THEMES, ThemeService } from './theme.service';

/** Theme picker: one chip per theme with a swatch of its colors. Auto follows the device. */
@Component({
  selector: 'app-theme-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="grid" role="group" [attr.aria-label]="i18n.t('Theme')">
      @for (t of themes; track t.id) {
        <button type="button" [attr.aria-pressed]="theme.choice() === t.id" (click)="theme.set(t.id)">
          <span class="swatch" [class.auto]="!t.bg" [style.background]="t.bg" aria-hidden="true">
            @if (t.accent) { <i [style.background]="t.accent"></i> }
          </span>
          {{ i18n.t(t.label) }}
        </button>
      }
    </div>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
    button { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 2px; border: 1px solid transparent; border-radius: 9px; background: transparent; font: 600 11px var(--font); color: var(--text); cursor: pointer; }
    button[aria-pressed='true'] { background: var(--surface); border-color: var(--link); }
    button:focus-visible { outline: 3px solid var(--focus); outline-offset: 1px; }
    .swatch { position: relative; width: 28px; height: 28px; border-radius: 50%; border: 1px solid var(--border); overflow: hidden; }
    .swatch i { position: absolute; right: 0; bottom: 0; width: 14px; height: 14px; border-radius: 50% 0 0 0; }
    .swatch.auto { background: linear-gradient(135deg, #f5f5f7 50%, #000 50%); }
  `,
})
export class ThemeSwitch {
  protected readonly theme = inject(ThemeService);
  protected readonly i18n = inject(I18n);
  protected readonly themes = THEMES;
}
