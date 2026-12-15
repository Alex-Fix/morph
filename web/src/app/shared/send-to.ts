import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../core/i18n/i18n.service';
import { Handoff, MAX_HANDOFF, targetsFor } from '../core/handoff/handoff';

/** "Send to…" menu for a result. Hands the text to another tool in this tab; nothing is uploaded. */
@Component({
  selector: 'app-send-to',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (targets().length) {
      <select class="send" [attr.aria-label]="i18n.t('Send result to another tool')" [disabled]="!ok()" [attr.title]="tooBig() ? i18n.t('The result is too large to send') : null" (change)="go($event)">
        <option value="">{{ i18n.t('Send to…') }}</option>
        @for (t of targets(); track t.label) { <option [value]="t.label">{{ label(t.label) }}</option> }
      </select>
    }
  `,
  styles: `
    .send { min-height: 36px; max-width: 14rem; text-overflow: ellipsis; padding: 0 10px; border-radius: 10px; border: 1px solid var(--control-border); background: var(--surface); color: var(--text); font: inherit; font-size: 14px; }
    .send:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .send:disabled { opacity: 0.5; }
    @media (hover: none) and (pointer: coarse) { .send { min-height: 44px; } }
  `,
})
export class SendTo {
  private readonly handoff = inject(Handoff);
  protected readonly i18n = inject(I18n);
  /** The tool this result comes from. */
  readonly from = input.required<string>();
  /** The text to send. */
  readonly text = input.required<string>();
  protected readonly targets = computed(() => targetsFor(this.from()));
  protected readonly tooBig = computed(() => this.text().length > MAX_HANDOFF);
  protected readonly ok = computed(() => !!this.text() && !this.tooBig());

  /** "Tool name (what it does)": both parts are translated. */
  protected label(l: string): string {
    const m = /^(.*) \((.+)\)$/.exec(l);
    return m ? `${this.i18n.t(m[1])} (${this.i18n.t(m[2])})` : this.i18n.t(l);
  }

  protected go(ev: Event) {
    const sel = ev.target as HTMLSelectElement;
    const t = this.targets().find((x) => x.label === sel.value);
    sel.value = '';
    if (t) this.handoff.send(this.text(), t);
  }
}
