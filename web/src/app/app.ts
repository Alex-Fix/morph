import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { APP_VERSION_VALUE } from './core/version/app-version';
import { StatsService } from './core/stats/stats.service';
import { GROUPS, TOOLS } from './core/tools/tool-registry';

@Component({
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly stats = inject(StatsService);
  protected readonly version = APP_VERSION_VALUE;
  protected readonly groups = GROUPS.map((g) => ({ name: g, tools: TOOLS.filter((t) => t.group === g) }));

  ngOnInit() {
    this.stats.start();
  }
}
