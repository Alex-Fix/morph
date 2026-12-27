import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../i18n/i18n.service';
import { ToolPrefs } from '../tools/tool-prefs';
import { TOOLS } from '../tools/tool-registry';
import { UnitAnswer } from '../units/unit-answers';
import { Job } from './jobs';
import { ToolSearch } from './tool-search';

let nextId = 0;

/** The answer to "10 km in miles", and "Go straight to": links to a tool's tab for the jobs that fit what was typed. Shown on the home page and, compact, in the menu. */
@Component({
  selector: 'app-job-links',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (answer(); as a) {
      <!-- A button, not a link: the amount goes to the converter in memory, never in an address. -->
      <button type="button" class="job" (click)="opened.emit(a)">
        <span class="icon" [style.background]="converter.color" aria-hidden="true">{{ converter.glyph }}</span>
        <span class="text"><b class="num">{{ a.text }}</b><small>{{ i18n.t(converter.name) }}</small></span>
        @if (enter()) { <kbd class="enter" aria-hidden="true">Enter ↵</kbd> }
        @if (!compact()) { <span class="go" aria-hidden="true">›</span> }
      </button>
      @if (search.failed() === a) { <p role="alert">{{ i18n.t('This tool could not be opened. Check your connection and try again.') }}</p> }
    }
    @if (rows().length) {
    <div class="cap" [id]="capId">{{ i18n.t('Go straight to') }}</div>
    <ul [attr.aria-labelledby]="capId">
      @for (r of rows(); track r.id) {
        <li><a class="job" [routerLink]="r.link" [queryParams]="r.params" [replaceUrl]="r.link === here()" (click)="prefs.visitAction(r.id)">
          <span class="icon" [style.background]="r.tool.color" aria-hidden="true">{{ r.tool.glyph }}</span>
          <span class="text"><b>{{ i18n.t(r.label) }}</b>@if (!compact()) { <small>{{ i18n.t(r.tool.name) }}</small> }</span>
          @if (enter() && !answer() && $first) { <kbd class="enter" aria-hidden="true">Enter ↵</kbd> }
          @if (!compact()) { <span class="go" aria-hidden="true">›</span> }
        </a></li>
      }
    </ul>
    }
  `,
  styleUrl: './job-links.scss',
  host: { '[class.compact]': 'compact()' },
})
export class JobLinks {
  protected readonly i18n = inject(I18n);
  protected readonly prefs = inject(ToolPrefs);
  protected readonly search = inject(ToolSearch);
  private readonly router = inject(Router);
  /** The page that is open. A job of the same tool replaces the history entry, so Back never seems dead. */
  protected readonly here = computed(() => { this.router.lastSuccessfulNavigation(); return this.router.url.split(/[?#]/)[0]; });
  readonly jobs = input.required<readonly Job[]>();
  readonly answer = input<UnitAnswer | null>(null);
  /** The answer was chosen: open the converter with it. */
  readonly opened = output<UnitAnswer>();
  /** The menu: icon and label only. */
  readonly compact = input(false);
  protected readonly converter = TOOLS.find((t) => t.id === 'utils')!;
  /** Marks the first row: Enter in the search box opens it. */
  readonly enter = input(false);
  protected readonly capId = `jobs-${nextId++}`;
  protected readonly rows = computed(() => this.jobs().map((j) => ({
    id: j.id, label: j.label, link: `/${j.tool}`, params: j.mode === undefined ? null : { do: j.mode }, tool: TOOLS.find((t) => t.id === j.tool)!,
  })));
}
