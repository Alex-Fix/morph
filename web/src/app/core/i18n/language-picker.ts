import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { LANGS, isLang, langFromPath, withLang } from './i18n';
import { I18n } from './i18n.service';

/** Interface language picker. Each language is written in its own language so it can always be found. */
@Component({
  selector: 'app-language-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="lang"><span>{{ i18n.t('Language') }}</span>
      <select [value]="i18n.lang()" (change)="pick($event)">
        @for (l of langs; track l.id) { <option [value]="l.id" [selected]="l.id === i18n.lang()" [attr.lang]="l.id">{{ l.name }}</option> }
      </select>
    </label>
  `,
  styles: `
    .lang { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 10px; font-size: 14px; color: var(--text); }
    select { min-height: 36px; max-width: 60%; padding: 0 8px; border-radius: 8px; border: 1px solid var(--control-border); background: var(--surface); color: var(--text); font: inherit; font-size: 14px; }
    :host-context(.desk) label > span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    :host-context(.desk) label { padding: 0; }
    :host-context(.desk) select { max-width: none; }
    select:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    @media (hover: none) and (pointer: coarse) { select { min-height: 44px; } }
  `,
})
export class LanguagePicker {
  protected readonly i18n = inject(I18n);
  protected readonly langs = LANGS;
  private readonly doc = inject(DOCUMENT);

  protected pick(ev: Event) {
    const v = (ev.target as HTMLSelectElement).value;
    if (!isLang(v)) return;
    this.i18n.set(v);
    // Each language has its own address, so a change opens the same page there (and keeps what is after the path).
    const loc = this.doc.defaultView?.location;
    if (!loc || langFromPath(loc.pathname) === (v === 'en' ? null : v)) return;
    const target = withLang(loc.pathname, v);
    if (target.startsWith('/') && !target.startsWith('//')) loc.assign(target + loc.search + loc.hash);
  }
}
