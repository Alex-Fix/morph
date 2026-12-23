import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ExtensionTip } from '../../core/extension/extension-tip';
import { FileHandoff } from '../../core/files/file-handoff';
import { StatsToggle } from '../../core/stats/stats-toggle';
import { I18n } from '../../core/i18n/i18n.service';
import { phoneLayout } from '../../core/layout/phone-layout';
import { JobLinks } from '../../core/search/job-links';
import { ToolSearch } from '../../core/search/tool-search';
import { TOOLS, TOOLS_BY_GROUP, ToolInfo } from '../../core/tools/tool-registry';
import { ToolPrefs } from '../../core/tools/tool-prefs';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, FormsModule, StatsToggle, NgTemplateOutlet, ExtensionTip, JobLinks],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:dragover)': 'onDragOver($event)', '(document:dragleave)': 'onDragLeave($event)', '(document:drop)': 'onDrop($event)' },
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  protected readonly prefs = inject(ToolPrefs);
  protected readonly i18n = inject(I18n);
  /** On phones the tools come first and the info cards follow them. */
  protected readonly phone = phoneLayout();
  protected readonly query = signal('');
  protected readonly dragging = signal(false);
  private readonly files = inject(FileHandoff);
  private readonly router = inject(Router);

  private static hasFiles(ev: DragEvent): boolean {
    return Array.from(ev.dataTransfer?.types ?? []).includes('Files');
  }

  /** A file dropped anywhere on the home page opens the "Open with" page, which lists the tools that can take it. */
  protected onDragOver(ev: DragEvent) {
    if (!HomePage.hasFiles(ev)) return;
    ev.preventDefault();
    this.dragging.set(true);
  }

  protected onDragLeave(ev: DragEvent) {
    // Only when the pointer has left the window: moving between elements also fires dragleave, and some browsers give no relatedTarget.
    if (!ev.relatedTarget && (ev.clientX <= 0 || ev.clientY <= 0 || ev.clientX >= window.innerWidth || ev.clientY >= window.innerHeight)) this.dragging.set(false);
  }

  protected onDrop(ev: DragEvent) {
    if (!HomePage.hasFiles(ev)) return;
    ev.preventDefault();
    this.dragging.set(false);
    const list = Array.from(ev.dataTransfer?.files ?? []);
    if (list.length === 0) return;
    this.files.hold(list);
    void this.router.navigate(['/open']);
  }

  private readonly byId = (ids: readonly string[]) => ids.map((id) => TOOLS.find((t) => t.id === id)).filter((t): t is ToolInfo => !!t && t.ready);
  protected readonly favorites = computed(() => this.byId(this.prefs.favorites()));
  protected readonly recent = computed(() => this.byId(this.prefs.recent()));
  protected readonly searching = computed(() => this.query().trim() !== '');
  private readonly search = inject(ToolSearch);
  private readonly found = computed(() => (this.searching() ? this.search.find(this.query()) : { jobs: [], tools: TOOLS }));
  protected readonly jobs = computed(() => this.found().jobs);
  protected readonly jobCount = computed(() => this.search.jobCount(this.jobs().length));
  /** What a search found, as one list; every tool when the box is empty, which the page then shows by group. */
  protected readonly tools = computed(() => this.found().tools);
  protected readonly groups = TOOLS_BY_GROUP;
}
