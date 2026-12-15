import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { Handoff } from '../handoff/handoff';
import { I18n } from '../i18n/i18n.service';
import { TOOLS } from '../tools/tool-registry';
import { toolIdFromUrl } from '../tools/tool-prefs';
import { HELP } from './help-data';

/**
 * A "Help" button above every tool page. It opens a side panel (a native modal dialog, so focus is trapped and Escape closes it)
 * with three steps for the tool and, for text tools, a button that fills the tool with an example.
 */
@Component({
  selector: 'app-help-button',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './help.scss',
  template: `
    @if (tool(); as t) {
      <div class="bar"><button type="button" class="open" aria-haspopup="dialog" (click)="show()"><span class="q" aria-hidden="true">?</span>{{ i18n.t('Help') }}<span class="sr-only">: {{ i18n.t(t.name) }}</span></button></div>
    }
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
export class HelpButton {
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly handoff = inject(Handoff);
  protected readonly i18n = inject(I18n);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private opener: HTMLElement | null = null;
  private readonly id = signal(toolIdFromUrl(this.router.url));
  protected readonly tool = computed(() => TOOLS.find((t) => t.id === this.id() && t.ready && HELP[t.id]) ?? null);
  protected readonly help = computed(() => HELP[this.tool()?.id ?? ''] ?? null);

  constructor() {
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe((e) => {
      this.id.set(toolIdFromUrl(e.urlAfterRedirects));
      const d = this.dlg().nativeElement;
      if (d.open) d.close();
    });
  }

  protected show() {
    const d = this.dlg().nativeElement;
    if (d.open) return;
    this.opener = this.doc.activeElement instanceof HTMLElement ? this.doc.activeElement : null;
    d.showModal();
  }

  protected close() {
    this.dlg().nativeElement.close();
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

  /**
   * Sends the example to the tool the user is on, the same way a result is sent from another tool. The page is left and
   * entered again (without a new history entry) so that it starts with the example.
   */
  protected async useSample() {
    const t = this.tool(), s = this.help()?.sample;
    if (!t || !s) return;
    this.opener = null;
    this.close();
    const left = await this.router.navigateByUrl('/', { skipLocationChange: true }).catch(() => false);
    // If the detour failed the tool is still showing; if the user picked another page meanwhile, leave them there.
    if (!left) { this.doc.getElementById('main')?.focus(); return; }
    if (this.router.url !== '/') return;
    this.handoff.send(s.text, { tool: t.id, label: t.name, mode: s.mode }, true);
    setTimeout(() => this.doc.getElementById('main')?.focus());
  }
}
