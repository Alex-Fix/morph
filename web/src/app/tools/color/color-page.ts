import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { ColorError, contrast, formatColor, nearestPassing, parseColor, toHex } from './color';
import { extractPalette, PaletteColor } from './palette';
import { readPixels } from './image-pixels';

@Component({
  selector: 'app-color-page',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './color-page.html',
  styleUrl: './color-page.scss',
})
export class ColorPage {
  protected readonly i18n = inject(I18n);
  private readonly stats = inject(StatsService);
  private readonly handoff = inject(Handoff);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly text = signal('#0066cc');
  protected readonly background = signal('#ffffff');
  protected readonly copied = signal<string | null>(null);
  protected readonly palette = signal<PaletteColor[]>([]);
  protected readonly paletteBusy = signal(false);
  protected readonly paletteError = signal<string | null>(null);
  private paletteRun = 0;

  constructor() {
    const h = this.handoff.take('color');
    if (h) this.text.set(h.text.trim().slice(0, 200));
  }

  protected readonly parsed = computed(() => {
    try {
      const rgb = parseColor(this.text());
      const f = formatColor(rgb);
      return { rgb, hex: f.hex, rows: [['HEX', f.hex], ['RGB', f.rgb], ['HSL', f.hsl], ['OKLCH', f.oklch]] as [string, string][], error: null as string | null };
    } catch (e) {
      return { rgb: null, hex: '#000000', rows: [] as [string, string][], error: e instanceof ColorError ? e.message : 'Something went wrong.' };
    }
  });

  protected readonly check = computed(() => {
    const fg = this.parsed().rgb;
    if (!fg) return null;
    try {
      const bg = parseColor(this.background());
      return { bg: toHex(bg), fg: toHex(fg), ...contrast(fg, bg), error: null as string | null };
    } catch {
      return { bg: '#ffffff', fg: '#000000', ratio: 0, aaNormal: false, aaLarge: false, aaaNormal: false, aaaLarge: false, error: 'The background is not a color I understand.' as string | null };
    }
  });

  /** For a pair that fails AA or AAA: the closest text colors and background colors that pass. */
  protected readonly suggestions = computed(() => {
    const c = this.check();
    const fg = this.parsed().rgb;
    if (!c || c.error || !fg || c.aaaNormal) return [];
    let bg: ReturnType<typeof parseColor>;
    try { bg = parseColor(this.background()); } catch { return []; }
    const out: { level: string; target: number; part: 'text' | 'background'; hex: string; ratio: number }[] = [];
    for (const [level, target, ok] of [['AA normal text', 4.5, c.aaNormal], ['AAA normal text', 7, false]] as const) {
      if (ok) continue;
      const t = nearestPassing(fg, bg, target);
      if (t) out.push({ level, target, part: 'text', hex: toHex(t.color), ratio: t.ratio });
      const b = nearestPassing(bg, fg, target);
      if (b) out.push({ level, target, part: 'background', hex: toHex(b.color), ratio: b.ratio });
    }
    return out;
  });

  protected use(s: { part: 'text' | 'background'; hex: string }) {
    if (s.part === 'text') this.text.set(s.hex); else this.background.set(s.hex);
    // The button goes away once the color passes; keep keyboard focus on the result instead of dropping it to the page top.
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('.ratio')?.focus());
  }

  /** Round down, so 2.995 does not read as a passing 3.00. */
  protected ratioText(r: number): string {
    return (Math.floor(r * 100) / 100).toFixed(2);
  }

  protected async onImage(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const run = ++this.paletteRun;
    this.paletteBusy.set(true);
    this.paletteError.set(null);
    try {
      const colors = extractPalette(await readPixels(file), 6);
      if (run !== this.paletteRun) return;
      this.palette.set(colors);
      if (colors.length === 0) this.paletteError.set('This image has no visible pixels.');
      void this.stats.record({ tool: 'color', converter: 'image-palette', inputExt: 'img', sizeBytes: file.size });
    } catch {
      if (run !== this.paletteRun) return;
      this.palette.set([]);
      this.paletteError.set('This file could not be opened as an image.');
    } finally {
      if (run === this.paletteRun) this.paletteBusy.set(false);
    }
  }

  protected percent(share: number): string {
    return share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`;
  }

  protected pick(hex: string) {
    this.text.set(hex);
  }

  protected pickBackground(hex: string) {
    this.background.set(hex);
  }

  protected swap() {
    const t = this.text();
    this.text.set(this.background());
    this.background.set(t);
  }

  protected async copy(key: string, value: string) {
    await copyText(value);
    this.copied.set(key);
    setTimeout(() => this.copied.set(null), 1500);
    void this.stats.record({ tool: 'color', converter: key.toLowerCase(), inputExt: 'txt', sizeBytes: value.length });
  }
}
