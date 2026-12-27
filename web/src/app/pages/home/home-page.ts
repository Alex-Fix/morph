import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ExtensionTip } from '../../core/extension/extension-tip';
import { FileHandoff } from '../../core/files/file-handoff';
import { StatsToggle } from '../../core/stats/stats-toggle';
import { I18n } from '../../core/i18n/i18n.service';
import { phoneLayout } from '../../core/layout/phone-layout';
import { JobLinks } from '../../core/search/job-links';
import { JOBS } from '../../core/search/jobs';
import { ToolSearch } from '../../core/search/tool-search';
import { TOOLS, TOOLS_BY_GROUP, ToolInfo } from '../../core/tools/tool-registry';
import { ToolPrefs } from '../../core/tools/tool-prefs';
import { UnitAnswer } from '../../core/units/unit-answers';
import { FileDrop } from '../../shared/file-drop';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, FormsModule, StatsToggle, NgTemplateOutlet, ExtensionTip, JobLinks, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  protected readonly prefs = inject(ToolPrefs);
  protected readonly i18n = inject(I18n);
  /** On phones the tools come first and the info cards follow them. */
  protected readonly phone = phoneLayout();
  protected readonly query = signal('');
  private readonly files = inject(FileHandoff);
  private readonly doc = inject(DOCUMENT);

  /** Files chosen, or dropped anywhere on the home page: the next page says what can be done with them. */
  protected onFiles(files: File[]) {
    void this.files.choose(files).then(() => this.focusPage());
  }

  private readonly byId = (ids: readonly string[]) => ids.map((id) => TOOLS.find((t) => t.id === id)).filter((t): t is ToolInfo => !!t && t.ready);
  protected readonly favorites = computed(() => this.byId(this.prefs.favorites()));
  /** With recent actions only (from a settings backup), their tools: then "Clear" still has its place. */
  protected readonly recent = computed(() => {
    const ids = this.prefs.recent();
    return this.byId(ids.length ? ids : [...new Set(this.prefs.recentActions().map((id) => JOBS.find((j) => j.id === id)!.tool))]);
  });
  protected readonly searching = computed(() => this.query().trim() !== '');
  private readonly search = inject(ToolSearch);
  private readonly found = computed(() => (this.searching() ? this.search.find(this.query()) : { jobs: [], tools: TOOLS, corrected: null, answer: null }));
  protected readonly jobs = computed(() => this.found().jobs);
  protected readonly answer = computed(() => this.found().answer);
  protected readonly jobCount = computed(() => this.search.jobCount(this.jobs().length));
  /** What was searched instead, when nothing fits the words typed. */
  protected readonly corrected = computed(() => { const c = this.found().corrected; return c === null ? null : this.search.correctedText(c); });
  /** What a search found, as one list; every tool when the box is empty, which the page then shows by group. */
  protected readonly tools = computed(() => this.found().tools);
  protected readonly groups = TOOLS_BY_GROUP;

  /** Enter opens the first result. The box is gone then, so the focus goes to the page that opened. */
  protected openFirst(ev: Event) {
    void this.search.openFirst(this.query(), ev as KeyboardEvent)?.then((ok) => { if (ok) this.focusPage(); });
  }

  /** The answer to "10 km in miles" was chosen. */
  protected openAnswer(a: UnitAnswer) {
    void this.search.openAnswer(a).then((end) => { if (end === 'opened') this.focusPage(); });
  }

  /** What had the focus is gone with this page. */
  private focusPage() {
    this.doc.getElementById('main')?.focus();
  }
}
