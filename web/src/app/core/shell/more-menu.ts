import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { I18n } from '../i18n/i18n.service';
import { APP_VERSION_VALUE } from '../version/app-version';

/** The "More" menu in the top bar: the pages that are not tools. A disclosure button with a panel of links. */
@Component({
  selector: 'app-more-menu',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'outside($event)', '(keydown.escape)': 'escape()' },
  template: `
    <button type="button" class="more" [attr.aria-expanded]="open()" aria-haspopup="true" aria-controls="more-panel" (click)="open.set(!open())">{{ i18n.t('More') }} <span aria-hidden="true">▾</span></button>
    @if (open()) {
      <div id="more-panel" class="panel" (click)="onPanelClick($event)">
        <a routerLink="/offline" routerLinkActive="active">{{ i18n.t('Offline use') }}</a>
        <a routerLink="/shortcuts" routerLinkActive="active">{{ i18n.t('Keyboard shortcuts') }}</a>
        <a routerLink="/feedback" routerLinkActive="active">{{ i18n.t('Feedback') }}</a>
        <a routerLink="/privacy" routerLinkActive="active">{{ i18n.t('Privacy') }}</a>
        <a href="https://github.com/Alex-Fix/morph" target="_blank" rel="noopener noreferrer">GitHub<span class="sr-only"> ({{ i18n.t('opens in a new tab') }})</span></a>
        <span class="version num">Morph v{{ version }}</span>
      </div>
    }
  `,
  styles: `
    :host { position: relative; display: block; }
    .more { font: inherit; font-size: 14px; font-weight: 600; color: var(--text); background: none; border: 1px solid var(--control-border); border-radius: 8px; padding: 0 12px; min-height: 36px; cursor: pointer; }
    .more:focus-visible, a:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .panel { position: absolute; right: 0; top: calc(100% + 6px); z-index: 30; min-width: 220px; display: flex; flex-direction: column; padding: 6px; border-radius: 12px; background: var(--surface); box-shadow: 0 0 0 1px var(--hairline), 0 8px 24px rgba(0, 0, 0, 0.18); }
    a { display: block; padding: 10px; border-radius: 8px; color: var(--text); text-decoration: none; font-size: 14px; }
    a:hover { background: var(--hover); }
    a.active { background: var(--active); font-weight: 600; }
    .version { padding: 8px 10px 4px; font-size: 12px; color: var(--muted); }
    .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  `,
})
export class MoreMenu {
  protected readonly i18n = inject(I18n);
  protected readonly version = APP_VERSION_VALUE;
  protected readonly open = signal(false);
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly doc = inject(DOCUMENT);

  protected outside(ev: Event) {
    if (this.open() && !this.el.nativeElement.contains(ev.target as Node)) this.open.set(false);
  }

  protected escape() {
    if (!this.open()) return;
    this.open.set(false);
    this.el.nativeElement.querySelector<HTMLElement>('.more')?.focus();
  }

  protected onPanelClick(ev: Event) {
    if ((ev.target as HTMLElement).closest('a')) this.open.set(false);
  }
}
