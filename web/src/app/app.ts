import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { TourOverlay } from './core/tour/tour';
import { Welcome } from './core/tour/welcome';
import { TourService } from './core/tour/tour.service';
import { APP_VERSION_VALUE } from './core/version/app-version';
import { ThemeSwitch } from './core/theme/theme-switch';
import { StatsService } from './core/stats/stats.service';
import { GROUPS, TOOLS, ToolInfo } from './core/tools/tool-registry';
import { ToolPrefs, toolIdFromUrl } from './core/tools/tool-prefs';
import { AppUpdate } from './core/update/app-update';
import { OfflineService } from './core/offline/offline.service';
import { SeoService } from './core/seo/seo.service';

@Component({
  imports: [TourOverlay, Welcome, RouterOutlet, RouterLink, RouterLinkActive, ThemeSwitch, NgTemplateOutlet],
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly stats = inject(StatsService);
  private readonly router = inject(Router);
  protected readonly tour = inject(TourService);
  protected readonly prefs = inject(ToolPrefs);
  protected readonly update = inject(AppUpdate);
  private readonly seo = inject(SeoService);
  protected readonly offline = inject(OfflineService);
  /** Phone layout only: whether the tool menu is expanded. Closes when a link is chosen. */
  protected readonly menuOpen = signal(false);
  protected readonly version = APP_VERSION_VALUE;
  protected readonly groups = GROUPS.map((g) => ({ name: g, tools: TOOLS.filter((t) => t.group === g) }));

  protected readonly favoriteTools = computed(() => this.prefs.favorites().map((id) => TOOLS.find((t) => t.id === id)).filter((t): t is ToolInfo => !!t));

  private readonly doc = inject(DOCUMENT);

  constructor() {
    // While the menu panel is open the page behind it must not scroll.
    effect(() => {
      this.doc.body.style.overflow = this.menuOpen() ? 'hidden' : '';
    });
    // Remember which tools were opened, to list them as "Recently used" on the home page.
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe((e) => this.prefs.visit(toolIdFromUrl(e.urlAfterRedirects)));
  }

  @HostListener('document:keydown.escape')
  protected onEscape() {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    this.doc.querySelector<HTMLElement>('.topbar .menu')?.focus();
  }

  /** Stars in the sidebar. Unstarring from the Favorites group would drop keyboard focus, so it moves to the same tool's star lower down. */
  protected toggleFavorite(id: string, fromFavorites: boolean) {
    const was = this.prefs.isFavorite(id);
    this.prefs.toggleFavorite(id);
    if (was && fromFavorites) setTimeout(() => this.doc.querySelector<HTMLElement>(`nav .group:not([aria-label]) .star[data-id="${id}"]`)?.focus());
  }

  /** Close the menu when a tool is chosen, but not when tapping padding, labels or the theme picker. */
  protected skipToMain(ev: Event) {
    ev.preventDefault();
    this.menuOpen.set(false);
    const main = this.doc.getElementById('main');
    main?.removeAttribute('inert'); // the template clears it on the next render; focus needs it gone now
    main?.focus();
  }

  protected onNavClick(ev: Event) {
    if ((ev.target as HTMLElement).closest('a')) this.menuOpen.set(false);
  }

  ngOnInit() {
    this.stats.start();
    this.update.start();
    this.seo.start();
    this.offline.start();
  }
}
