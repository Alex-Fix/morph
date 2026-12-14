import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { StatsToggle } from '../../core/stats/stats-toggle';
import { I18n } from '../../core/i18n/i18n.service';
import { TOOLS, ToolInfo } from '../../core/tools/tool-registry';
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
  protected readonly i18n = inject(I18n);
  protected readonly query = signal('');
  private readonly byId = (ids: readonly string[]) => ids.map((id) => TOOLS.find((t) => t.id === id)).filter((t): t is ToolInfo => !!t && t.ready);
  protected readonly favorites = computed(() => this.byId(this.prefs.favorites()));
  protected readonly recent = computed(() => this.byId(this.prefs.recent()));
  protected readonly searching = computed(() => this.query().trim() !== '');
  protected readonly tools = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return TOOLS;
    return TOOLS.filter((t) => `${t.name} ${this.i18n.t(t.name)} ${t.group} ${this.i18n.t(t.group)} ${t.description}`.toLowerCase().includes(q));
  });
}
