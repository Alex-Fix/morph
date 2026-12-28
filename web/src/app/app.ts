import { InstallPrompt } from './core/pwa/install-prompt';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { FileHandoff, listenForLaunchFiles } from './core/files/file-handoff';
import { ChangeDetectionStrategy, Component, HostListener, OnInit, ViewContainerRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { lazyPart } from './core/lazy/lazy-part';
import { TourService } from './core/tour/tour.service';
import { APP_VERSION_VALUE } from './core/version/app-version';
import { ThemeSwitch } from './core/theme/theme-switch';
import { StatsService } from './core/stats/stats.service';
import type { UnitAnswer } from './core/units/unit-answers';
import { JobLinks } from './core/search/job-links';
import { ToolSearch } from './core/search/tool-search';
import { TOOLS, TOOLS_BY_GROUP, ToolInfo } from './core/tools/tool-registry';
import { STORE_LISTING_URL } from './core/extension/extension-ids';
import { GetExtension } from './core/extension/get-extension';
import { ExtensionSync } from './core/extension/extension-sync';
import { ToolPrefs, toolIdFromUrl } from './core/tools/tool-prefs';
import { AppUpdate } from './core/update/app-update';
import { OfflineService } from './core/offline/offline.service';
import { SeoService } from './core/seo/seo.service';
import { I18n } from './core/i18n/i18n.service';
import { watchIntake } from './core/i18n/offer-guard';
import { LanguagePicker } from './core/i18n/language-picker';
import { QuickOpen } from './core/palette/quick-open';
import { isMac } from './core/platform/mac';
import { Shortcuts } from './core/shortcuts/shortcuts.service';
import { showKeys } from './core/shortcuts/shortcut-keys';
import { HelpButton } from './core/help/help';
import { ExtensionBanner } from './core/extension/extension-banner';

@Component({
  imports: [FormsModule, RouterOutlet, RouterLink, RouterLinkActive, ThemeSwitch, NgTemplateOutlet, QuickOpen, LanguagePicker, HelpButton, ExtensionBanner, JobLinks],
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App implements OnInit {
  private readonly stats = inject(StatsService);
  private readonly router = inject(Router);
  protected readonly tour = inject(TourService);
  private readonly tourSlot = viewChild.required('tourSlot', { read: ViewContainerRef });
  /** The spotlight and card of the tour. */
  protected readonly tourOverlay = lazyPart(() => import('./core/tour/tour').then((m) => m.TourOverlay), this.tourSlot);
  /** The greeting of the first visit. */
  protected readonly welcome = lazyPart(() => import('./core/tour/welcome').then((m) => m.Welcome), this.tourSlot);
  protected readonly prefs = inject(ToolPrefs);
  protected readonly update = inject(AppUpdate);
  private readonly seo = inject(SeoService);
  protected readonly i18n = inject(I18n);
  private readonly offerSlot = viewChild.required('offerSlot', { read: ViewContainerRef });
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
  private readonly search = inject(ToolSearch);
  protected readonly searching = computed(() => this.query().trim() !== '');
  /** While someone searches: job links and one flat list of tools, in the order the home page and Ctrl+K use. */
  protected readonly found = computed(() => (this.searching() ? this.search.find(this.query()) : { jobs: [], tools: [], corrected: null, answer: null }));
  /** For screen readers. One text in an element that is always there, because a live region added together with its text is often not read. */
  protected readonly searchStatus = computed(() => {
    if (!this.searching()) return '';
    return this.noMatch() ? this.i18n.t('No tool matches "{q}".', { q: this.query() }) : this.search.status(this.found());
  });
  /** What was searched instead, when nothing fits the words typed. */
  protected readonly corrected = computed(() => { const c = this.found().corrected; return c === null ? null : this.search.correctedText(c); });
  protected readonly noMatch = computed(() => this.searching() && !this.found().answer && this.found().tools.length === 0);
  protected readonly groups = TOOLS_BY_GROUP;
  protected readonly favoriteTools = computed(() => this.prefs.favorites().map((id) => TOOLS.find((t) => t.id === id)).filter((t): t is ToolInfo => !!t));
  /** Tool groups start closed to keep the list short; the group of the tool you are on opens by itself. */
  protected readonly opened = signal<ReadonlySet<string>>(new Set());
  protected isOpen(group: string): boolean { return this.opened().has(group); }
  protected toggleGroup(group: string): void {
    this.opened.update((s) => { const n = new Set(s); if (!n.delete(group)) n.add(group); return n; });
  }

  private readonly doc = inject(DOCUMENT);
  /** Every page is translated, so screen readers read the page in the language shown. */
  protected readonly contentLang = computed(() => this.i18n.shown());
  private readonly keys = inject(Shortcuts);
  protected readonly shortcut = computed(() => showKeys(this.keys.keys('quick-open')[0], isMac()));

  constructor() {
    // Tell the browser extension (when there is one) which tools are pinned and recent: ids only.
    inject(ExtensionSync);
    // The bar that offers the browser's language: loaded only for someone who gets the offer.
    if (this.i18n.offer()) {
      watchIntake();
      lazyPart(() => import('./core/i18n/language-offer').then((m) => m.LanguageOffer), this.offerSlot);
    }
    // Files opened from the installed app ("Open with Morph") go to the Open with page.
    listenForLaunchFiles(inject(FileHandoff));
    // A tour that nobody can see (offline before it was saved) ends at once, and a line says so.
    effect(() => { if (this.tour.active()) void this.tourOverlay.get().then((shown) => { this.tour.failed.set(!shown); if (!shown) this.tour.stop(false); }); });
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

  /** Enter opens the first result: the answer to an amount, a job link when there is one, else the first tool. */
  protected openFirst(ev: Event): void {
    const q = this.query();
    const maybeAnswer = !!this.found().answer || !!this.search.pendingAnswer(q);
    const opened = this.search.openFirst(this.query, ev as KeyboardEvent);
    if (!opened) return;
    // An amount: nothing may have opened, and then the text stays.
    if (!maybeAnswer) this.leaveSearch(q);
    void opened.then((ok) => { if (!ok) return; this.leaveSearch(q); this.focusMain(); });
  }

  /** After a result of the menu has opened, unless the person went on to something else. */
  private focusMain(): void {
    const at = this.doc.activeElement;
    if (at && at !== this.doc.body && !at.closest('#tools-nav')) return;
    const main = this.doc.getElementById('main');
    main?.removeAttribute('inert'); // the menu was open; the template clears it on the next render
    main?.focus();
  }

  private leaveSearch(q: string): void {
    if (this.query() !== q) return; // something else has been typed meanwhile
    this.query.set('');
    this.menuOpen.set(false);
  }

  /** The answer to "10 km in miles" was chosen. */
  protected openAnswer(a: UnitAnswer): void {
    const q = this.query();
    void this.search.openAnswer(a).then((end) => {
      if (end !== 'opened') return;
      this.leaveSearch(q);
      this.focusMain();
    });
  }

  /** Escape clears the box. */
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
