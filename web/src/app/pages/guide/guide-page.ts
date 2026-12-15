import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n/i18n.service';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { StatsToggle } from '../../core/stats/stats-toggle';
import { ThemeService } from '../../core/theme/theme.service';
import { TourService } from '../../core/tour/tour.service';
import { ThemeSwitch } from '../../core/theme/theme-switch';
import { ToolPrefs } from '../../core/tools/tool-prefs';
import { formatJson } from '../../tools/json/json-format';
import { AutoState, countDone, GUIDE_KEY, GuideStep, isDone, parseDone, RECIPES, STEPS, toggleDone, INSTALL_EXTRAS, INSTALL_GUIDES, detectDevice } from './guide';

const SAMPLE = '{"name":"Morph","private":true,"tools":["json","pdf","image"],"nested":{"a":1,"b":[1,2,3]}}';

@Component({
  selector: 'app-guide-page',
  imports: [FormsModule, RouterLink, StatsToggle, ThemeSwitch],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './guide-page.html',
  styleUrl: './guide-page.scss',
})
export class GuidePage {
  protected readonly i18n = inject(I18n);
  private readonly prefs = inject(ToolPrefs);
  private readonly theme = inject(ThemeService);
  protected readonly tour = inject(TourService);
  private readonly doc = inject(DOCUMENT);
  private readonly win = this.doc.defaultView;

  protected readonly steps = STEPS;
  protected readonly recipes = RECIPES;
  private readonly done = signal<string[]>(this.load());
  private readonly offlineReady = signal(!!this.win?.navigator.serviceWorker?.controller);
  private readonly prompt = signal<{ prompt: () => Promise<unknown> } | null>(null);
  protected readonly canInstall = computed(() => !!this.prompt() && !this.installed());
  protected readonly guides = INSTALL_GUIDES;
  protected readonly extras = INSTALL_EXTRAS;
  protected readonly myDevice = detectDevice(this.win?.navigator.userAgent ?? '', this.win?.navigator.maxTouchPoints ?? 0);
  protected readonly orderedGuides = [...INSTALL_GUIDES].sort((a, b) => Number(b.id === this.myDevice) - Number(a.id === this.myDevice));
  private readonly installed = signal(!!this.win?.matchMedia?.('(display-mode: standalone)').matches);

  protected readonly auto = computed<AutoState>(() => ({
    tour: this.tour.finished(),
    favorite: this.prefs.favorites().length > 0,
    theme: this.theme.choice() !== 'auto',
    offline: this.offlineReady(),
    installed: this.installed(),
  }));
  protected readonly count = computed(() => countDone(this.done(), this.auto()));
  protected readonly total = STEPS.length;
  protected readonly allDone = computed(() => this.count() === this.total);

  protected async install() {
    const p = this.prompt();
    if (!p) return;
    this.prompt.set(null);
    try { await p.prompt(); } catch { /* the user closed it or the browser refused */ }
  }

  protected readonly jsonIn = signal(SAMPLE);
  protected readonly jsonOut = signal('');
  protected readonly jsonError = signal<string | null>(null);

  constructor() {
    const w = this.win;
    if (w) {
      const onPrompt = (e: Event) => { e.preventDefault(); this.prompt.set(e as unknown as { prompt: () => Promise<unknown> }); };
      const onInstalled = () => { this.installed.set(true); this.prompt.set(null); };
      w.addEventListener('beforeinstallprompt', onPrompt);
      w.addEventListener('appinstalled', onInstalled);
      inject(DestroyRef).onDestroy(() => { w.removeEventListener('beforeinstallprompt', onPrompt); w.removeEventListener('appinstalled', onInstalled); });
    }
    const sw = this.win?.navigator.serviceWorker;
    if (sw) {
      const onChange = () => this.offlineReady.set(!!sw.controller);
      sw.addEventListener('controllerchange', onChange);
      inject(DestroyRef).onDestroy(() => sw.removeEventListener('controllerchange', onChange));
    }
  }

  protected isDone(step: GuideStep): boolean { return isDone(step, this.done(), this.auto()); }
  protected isTicked(step: GuideStep): boolean { return this.done().includes(step.id); }

  protected toggle(step: GuideStep): void {
    this.done.set(toggleDone(this.done(), step.id));
    this.save();
  }

  protected reset(): void {
    this.done.set([]);
    this.tour.reset();
    this.jsonOut.set('');
    this.jsonError.set(null);
    this.save();
  }

  protected runJson(): void {
    try {
      this.jsonOut.set(formatJson({ text: this.jsonIn(), mode: 'pretty', indent: 2 }).text);
      this.jsonError.set(null);
      if (!this.done().includes('json')) { this.done.set([...this.done(), 'json']); this.save(); }
    } catch (e) {
      this.jsonOut.set('');
      this.jsonError.set(e instanceof ToolError ? e.message : 'That is not valid JSON.');
    }
  }

  private load(): string[] {
    try { return parseDone(this.doc.defaultView?.localStorage.getItem(GUIDE_KEY) ?? null); } catch { return []; }
  }

  private save(): void {
    try {
      const ls = this.win?.localStorage;
      if (!ls) return;
      if (this.done().length) ls.setItem(GUIDE_KEY, JSON.stringify(this.done())); else ls.removeItem(GUIDE_KEY);
    } catch { /* storage blocked: progress lasts until the page closes */ }
  }
}
