import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { StatsToggle } from '../../core/stats/stats-toggle';
import { TOOLS } from '../../core/tools/tool-registry';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, FormsModule, StatsToggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  protected readonly query = signal('');
  protected readonly tools = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return TOOLS;
    return TOOLS.filter((t) => `${t.name} ${t.group} ${t.description}`.toLowerCase().includes(q));
  });
}
