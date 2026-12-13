import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ThemeChoice, ThemeService } from './theme.service';

@Component({
  selector: 'app-theme-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="seg" role="group" aria-label="Theme">
      @for (c of choices; track c.id) {
        <button type="button" [attr.aria-pressed]="theme.choice() === c.id" (click)="theme.set(c.id)">{{ c.label }}</button>
      }
    </div>
  `,
  styles: `
    .seg { display: flex; padding: 2px; border-radius: 9px; background: var(--fill); }
    button { flex: 1; min-height: 30px; padding: 0 10px; border: 0; border-radius: 7px; font: 600 12px var(--font); color: var(--text); background: transparent; cursor: pointer; }
    button[aria-pressed='true'] { background: var(--surface); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18); }
    button:focus-visible { outline: 3px solid rgba(0, 102, 204, 0.5); outline-offset: 1px; }
  `,
})
export class ThemeSwitch {
  protected readonly theme = inject(ThemeService);
  protected readonly choices: readonly { id: ThemeChoice; label: string }[] = [
    { id: 'auto', label: 'Auto' },
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
  ];
}
