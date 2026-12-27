import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Handoff } from '../handoff/handoff';
import { I18n } from '../i18n/i18n.service';
import { TOOLS } from '../tools/tool-registry';
import { HELP } from './help-data';

/**
 * The side panel of the "Help" button (a native modal dialog, so focus is trapped and Escape closes it) with three steps for the tool
 * and, for text tools, a button that fills the tool with an example.
 */
@Component({
  selector: 'app-help-panel',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './help-panel.scss',
  template: `
    <dialog #dlg [attr.aria-label]="i18n.t('Help') + (tool() ? ': ' + i18n.t(tool()!.name) : '')" (close)="onClose()" (click)="onBackdrop($event)">
      @if (tool(); as t) {
        <div class="panel">
          <div class="top">
            <h2>{{ i18n.t(t.name) }}</h2>
            <button type="button" class="x" [attr.aria-label]="i18n.t('Close')" (click)="close()"><span aria-hidden="true">✕</span></button>
          </div>
          <h3>{{ i18n.t('How to use it') }}</h3>
          <ol>
            @for (s of help()!.steps; track s) { <li>{{ i18n.t(s) }}</li> }
          </ol>
          @if (help()!.sample; as s) {
            <h3>{{ i18n.t('Try an example') }}</h3>
            <pre class="sample" tabindex="0" [attr.aria-label]="i18n.t('Example input')">{{ preview(s.text) }}</pre>
            <button type="button" class="primary" (click)="useSample()">{{ i18n.t('Use this example') }}</button>
            <p class="note">{{ i18n.t('It replaces what is in the tool now.') }}</p>
          }
          <p class="more"><a routerLink="/guide" (click)="close()">{{ i18n.t('Guide: how to use Morph') }}</a></p>
        </div>
      }
    </dialog>
  `,
})
export class HelpPanel {
  private readonly doc = inject(DOCUMENT);
  private readonly handoff = inject(Handoff);
  protected readonly i18n = inject(I18n);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private readonly view = inject(ChangeDetectorRef);
  private opener: HTMLElement | null = null;
  private readonly id = signal('');
  protected readonly tool = computed(() => TOOLS.find((t) => t.id === this.id() && HELP[t.id]) ?? null);
  protected readonly help = computed(() => HELP[this.tool()?.id ?? ''] ?? null);

  show(id: string) {
    const d = this.dlg().nativeElement;
    if (d.open) return;
    this.id.set(id);
    this.view.detectChanges(); // the browser puts the focus on the first button when it opens
    this.opener = this.doc.activeElement instanceof HTMLElement ? this.doc.activeElement : null;
    d.showModal();
  }

  close() {
    const d = this.dlg().nativeElement;
    if (d.open) d.close();
  }

  protected onClose() {
    if (this.doc.activeElement === this.doc.body) this.opener?.focus();
    this.opener = null;
  }

  protected onBackdrop(e: MouseEvent) {
    if (e.target === this.dlg().nativeElement) this.close();
  }

  /** The first lines of the example, so the panel stays short. */
  protected preview(text: string): string {
    const lines = text.split('\n');
    const cut = lines.length > 6 ? lines.slice(0, 6).join('\n') + '\n…' : text;
    return cut.length > 400 ? cut.slice(0, 400) + '…' : cut;
  }

  /** Sends the example to the tool the user is on, the same way a result is sent from another tool: the page starts again with it. */
  protected useSample() {
    const t = this.tool(), s = this.help()?.sample;
    if (!t || !s) return;
    this.opener = null;
    this.close();
    this.handoff.send(s.text, { tool: t.id, label: t.name, mode: s.mode }, true);
    // The page area stays while the page in it is made anew.
    this.doc.getElementById('main')?.focus();
  }
}
