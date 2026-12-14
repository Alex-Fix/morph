import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Handoff, MAX_HANDOFF, targetsFor } from '../core/handoff/handoff';

/** "Send to…" menu for a result. Hands the text to another tool in this tab; nothing is uploaded. */
@Component({
  selector: 'app-send-to',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (targets().length) {
      <select class="send" aria-label="Send result to another tool" [disabled]="!ok()" [attr.title]="tooBig() ? 'The result is too large to send' : null" (change)="go($event)">
        <option value="">Send to…</option>
        @for (t of targets(); track t.label) { <option [value]="t.label">{{ t.label }}</option> }
      </select>
    }
  `,
  styles: `
    .send { min-height: 36px; max-width: 100%; padding: 0 10px; border-radius: 10px; border: 1px solid var(--control-border); background: var(--surface); color: var(--text); font: inherit; font-size: 14px; }
    .send:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .send:disabled { opacity: 0.5; }
    @media (hover: none) and (pointer: coarse) { .send { min-height: 44px; } }
  `,
})
export class SendTo {
  private readonly handoff = inject(Handoff);
  /** The tool this result comes from. */
  readonly from = input.required<string>();
  /** The text to send. */
  readonly text = input.required<string>();
  protected readonly targets = computed(() => targetsFor(this.from()));
  protected readonly tooBig = computed(() => this.text().length > MAX_HANDOFF);
  protected readonly ok = computed(() => !!this.text() && !this.tooBig());

  protected go(ev: Event) {
    const sel = ev.target as HTMLSelectElement;
    const t = this.targets().find((x) => x.label === sel.value);
    sel.value = '';
    if (t) this.handoff.send(this.text(), t);
  }
}
