import { InstallPrompt } from './core/pwa/install-prompt';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { FileHandoff, listenForLaunchFiles } from './core/files/file-handoff';
import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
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
import { STORE_LISTING_URL } from './core/extension/extension-ids';
import { GetExtension } from './core/extension/get-extension';
import { ExtensionSync } from './core/extension/extension-sync';
import { ToolPrefs, toolIdFromUrl } from './core/tools/tool-prefs';
import { AppUpdate } from './core/update/app-update';
import { OfflineService } from './core/offline/offline.service';
import { SeoService } from './core/seo/seo.service';
import { I18n } from './core/i18n/i18n.service';
import { LanguagePicker } from './core/i18n/language-picker';
import { Palette, isMac } from './core/palette/palette';
import { Shortcuts } from './core/shortcuts/shortcuts.service';
import { showKeys } from './core/shortcuts/shortcut-keys';
import { HelpButton } from './core/help/help';
import { ExtensionBanner } from './core/extension/extension-banner';

@Component({
  imports: [FormsModule, TourOverlay, Welcome, RouterOutlet, RouterLink, RouterLinkActive, ThemeSwitch, NgTemplateOutlet, Palette, LanguagePicker, HelpButton, ExtensionBanner],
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
  protected readonly i18n = inject(I18n);
  protected readonly offline = inject(OfflineService);
  private readonly installPrompt = inject(InstallPrompt); // starts listening for the install offer early
  /** Phone layout only: whether the tool menu is expanded. Closes when a link is chosen. */
  protected readonly menuOpen = signal(false);
  /** Offers the browser extension in the menu where it can be installed and is not there. */
  protected readonly getExtension = inject(GetExtension);
  protected readonly listingUrl = STORE_LISTING_URL;
  protected readonly version = APP_VERSION_VALUE;
  /** What was typed in the menu's search box. */
  protected readonly query = signal('');
  private readonly match = (t: ToolInfo) => {
    const q = this.query().trim().toLowerCase();
    return !q || `${t.name} ${this.i18n.t(t.name)} ${t.group} ${this.i18n.t(t.group)} ${t.description} ${this.i18n.t(t.description)}`.toLowerCase().includes(q);
  };
  protected readonly groups = computed(() => GROUPS.map((g) => ({ name: g, tools: TOOLS.filter((t) => t.group === g && this.match(t)) })).filter((g) => g.tools.length));
  protected readonly favoriteTools = computed(() => this.prefs.favorites().map((id) => TOOLS.find((t) => t.id === id)).filter((t): t is ToolInfo => !!t && this.match(t)));
  /** Tool groups start closed to keep the list short; the group of the tool you are on opens by itself. */
  protected readonly opened = signal<ReadonlySet<string>>(new Set());
  protected isOpen(group: string): boolean { return this.searching() || this.opened().has(group); }
  protected toggleGroup(group: string): void {
    this.opened.update((s) => { const n = new Set(s); if (!n.delete(group)) n.add(group); return n; });
  }
  protected readonly searching = computed(() => this.query().trim() !== '');
  protected readonly noMatch = computed(() => this.searching() && this.groups().length === 0);

  private readonly doc = inject(DOCUMENT);
  /** Every page is translated, so screen readers read the page in the language shown. */
  protected readonly contentLang = computed(() => this.i18n.shown());
  private readonly keys = inject(Shortcuts);
  protected readonly shortcut = computed(() => showKeys(this.keys.keys('quick-open')[0], isMac()));

  constructor() {
    // Tell the browser extension (when there is one) which tools are pinned and recent: ids only.
    inject(ExtensionSync);
    // Files opened from the installed app ("Open with Morph") go to the Open with page.
    listenForLaunchFiles(inject(FileHandoff), this.router);
    // While the menu panel is open the page behind it must not scroll.
    effect(() => {
      this.doc.body.style.overflow = this.menuOpen() ? 'hidden' : '';
    });
    // Remember which tools were opened, to list them as "Recently used" on the home page.
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), takeUntilDestroyed()).subscribe((e) => {
      const id = toolIdFromUrl(e.urlAfterRedirects);
      this.prefs.visit(id);
      const group = TOOLS.find((t) => t.id === id)?.group;
      if (group && !this.opened().has(group)) this.opened.update((s) => new Set(s).add(group));
    });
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
    if (was && fromFavorites) setTimeout(() => {
      // The tool's own group may be collapsed; then focus the next favorite, or the search box.
      const target = this.doc.querySelector<HTMLElement>(`nav .group:not([aria-label]) .star[data-id="${id}"]`) ?? this.doc.querySelector<HTMLElement>('nav .group[aria-label] .star') ?? this.doc.querySelector<HTMLElement>('nav .menu-search');
      target?.focus();
    });
  }

  /** Enter opens the first match, Escape clears the box. */
  protected openFirst(): void {
    const q = this.query().trim().toLowerCase();
    const all = this.groups().flatMap((g) => g.tools).filter((t) => t.ready);
    // A name match beats a match in the description: "pdf" opens the PDF tool, not a photo tool that mentions PDF.
    const first = all.find((t) => t.id === q) ?? all.find((t) => `${t.name} ${this.i18n.t(t.name)}`.toLowerCase().includes(q)) ?? all[0];
    if (!first) return;
    this.query.set('');
    this.menuOpen.set(false);
    void this.router.navigate(['/', first.id]);
  }

  protected clearQuery(ev: Event): void {
    if (!this.searching()) return; // let Escape close the phone menu
    ev.stopPropagation();
    this.query.set('');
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
