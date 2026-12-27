import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../i18n/i18n.service';
import { ToolPrefs } from '../tools/tool-prefs';
import { TOOLS } from '../tools/tool-registry';
import { Job } from './jobs';

let nextId = 0;

/** "Go straight to": links to a tool's tab for the jobs that fit what was typed. Shown on the home page and, compact, in the menu. */
@Component({
  selector: 'app-job-links',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cap" [id]="capId">{{ i18n.t('Go straight to') }}</div>
    <ul [attr.aria-labelledby]="capId">
      @for (r of rows(); track r.id) {
        <li><a class="job" [routerLink]="r.link" [queryParams]="r.params" [replaceUrl]="r.link === here()" (click)="prefs.visitAction(r.id)">
          <span class="icon" [style.background]="r.tool.color" aria-hidden="true">{{ r.tool.glyph }}</span>
          <span class="text"><b>{{ i18n.t(r.label) }}</b>@if (!compact()) { <small>{{ i18n.t(r.tool.name) }}</small> }</span>
          @if (enter() && $first) { <kbd class="enter" aria-hidden="true">Enter ↵</kbd> }
          @if (!compact()) { <span class="go" aria-hidden="true">›</span> }
        </a></li>
      }
    </ul>
  `,
  styleUrl: './job-links.scss',
  host: { '[class.compact]': 'compact()' },
})
export class JobLinks {
  protected readonly i18n = inject(I18n);
  protected readonly prefs = inject(ToolPrefs);
  private readonly router = inject(Router);
  /** The page that is open. A job of the same tool replaces the history entry, so Back never seems dead. */
  protected readonly here = computed(() => { this.router.lastSuccessfulNavigation(); return this.router.url.split(/[?#]/)[0]; });
  readonly jobs = input.required<readonly Job[]>();
  /** The menu: icon and label only. */
  readonly compact = input(false);
  /** Marks the first link: Enter in the search box opens it. */
  readonly enter = input(false);
  protected readonly capId = `jobs-${nextId++}`;
  protected readonly rows = computed(() => this.jobs().map((j) => ({
    id: j.id, label: j.label, link: `/${j.tool}`, params: j.mode === undefined ? null : { do: j.mode }, tool: TOOLS.find((t) => t.id === j.tool)!,
  })));
}
