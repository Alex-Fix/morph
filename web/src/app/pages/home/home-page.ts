import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { StatsToggle } from '../../core/stats/stats-toggle';
import { TOOLS, ToolInfo } from '../../core/tools/tool-registry';
import { TourService } from '../../core/tour/tour.service';
import { ToolPrefs } from '../../core/tools/tool-prefs';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, FormsModule, StatsToggle, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  protected readonly prefs = inject(ToolPrefs);
  protected readonly tour = inject(TourService);
  private readonly doc = inject(DOCUMENT);
  protected readonly query = signal('');
  private readonly byId = (ids: readonly string[]) => ids.map((id) => TOOLS.find((t) => t.id === id)).filter((t): t is ToolInfo => !!t && t.ready);
  protected readonly favorites = computed(() => this.byId(this.prefs.favorites()));
  protected readonly recent = computed(() => this.byId(this.prefs.recent()));
  protected readonly searching = computed(() => this.query().trim() !== '');
  protected readonly tools = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return TOOLS;
    return TOOLS.filter((t) => `${t.name} ${t.group} ${t.description}`.toLowerCase().includes(q));
  });

  protected startTour(): void {
    void this.tour.start();
  }

  /** Hides the invitation for good and keeps keyboard focus on the page content (not the search box, which would open a phone keyboard). */
  protected dismissBanner(): void {
    this.tour.dismissBanner();
    setTimeout(() => this.doc.getElementById('main')?.focus({ preventScroll: true }));
  }
}
