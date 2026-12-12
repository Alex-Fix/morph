import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatsToggle } from '../../core/stats/stats-toggle';
import { TOOLS } from '../../core/tools/tool-registry';

@Component({
  selector: 'app-home-page',
  imports: [RouterLink, StatsToggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  protected readonly tools = TOOLS;
}
