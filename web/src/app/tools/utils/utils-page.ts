import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { readConversion } from '../../core/units/conversion';
import { Handoff } from '../../core/handoff/handoff';
import { I18n } from '../../core/i18n/i18n.service';
import { copyText } from '../../core/platform/clipboard';
import { StatsService } from '../../core/stats/stats.service';
import { BaseError, convertAll } from './bases';
import { lorem, Unit as LoremUnit, MAX_COUNT } from './lorem';
import { entropyBits, generatePassword, MAX_LENGTH, MIN_LENGTH, PasswordError, PasswordOptions, secureInt, strength } from './password';
import { CATEGORIES, convertUnit, formatNumber, parseQuantity, UnitError } from '../../core/units/units';
import { followTab } from '../../core/search/follow-tab';
import { Tab, tabList } from '../../core/search/tabs';

type Mode = Tab<'utils'>;

@Component({
  selector: 'app-utils-page',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './utils-page.html',
  styleUrls: ['../../shared/tool-page.scss', '../../shared/swap-button.scss'],
})
export class UtilsPage {
  private readonly stats = inject(StatsService);
  private readonly handoff = inject(Handoff);
  protected readonly i18n = inject(I18n);

  protected readonly modes = tabList('utils');
  protected readonly mode = signal<Mode>('units');
  protected readonly copied = signal<string | null>(null);

  // units
  protected readonly categories = CATEGORIES;
  protected readonly category = signal('length');
  protected readonly units = computed(() => CATEGORIES.find((c) => c.id === this.category())!.units);
  protected readonly amount = signal<number | null>(1);
  protected readonly from = signal('mi');
  protected readonly to = signal('km');
  protected readonly unitResult = computed(() => {
    try {
      const a = this.amount();
      if (a === null) return { text: '', error: null as string | null };
      return { text: formatNumber(convertUnit(this.category(), a, this.from(), this.to())), error: null as string | null };
    } catch (e) {
      return { text: '', error: e instanceof UnitError ? e.message : 'Something went wrong.' };
    }
  });

  // password
  protected readonly minLen = MIN_LENGTH;
  protected readonly maxLen = MAX_LENGTH;
  protected readonly pw = signal<PasswordOptions>({ length: 20, lower: true, upper: true, digits: true, symbols: true, noLookalikes: false });
  protected readonly password = signal('');
  protected readonly pwError = signal<string | null>(null);
  protected readonly bits = computed(() => entropyBits(this.pw()));
  protected readonly strengthLabel = computed(() => strength(this.bits()));

  // bases
  protected readonly baseFrom = signal(10);
  protected readonly baseInput = signal('255');
  protected readonly bases = computed(() => {
    try {
      return { rows: convertAll(this.baseInput(), this.baseFrom()), error: null as string | null };
    } catch (e) {
      return { rows: [], error: e instanceof BaseError ? e.message : 'Something went wrong.' };
    }
  });

  // lorem
  protected readonly loremMax = MAX_COUNT;
  protected readonly loremUnit = signal<LoremUnit>('paragraphs');
  protected readonly loremCount = signal(3);
  protected readonly loremStart = signal(true);
  protected readonly loremText = signal('');

  constructor() {
    // From the answer in a search box, both units; "5 km" from the browser extension gets a sensible unit to convert to.
    const h = this.handoff.take('utils');
    const q = h ? (readConversion(h.text) ?? parseQuantity(h.text)) : null;
    if (q) { this.category.set(q.category); this.amount.set(q.amount); this.from.set(q.from); this.to.set(q.to); }
    this.newPassword();
    this.newLorem();
    followTab('utils', (tab) => this.setMode(tab));
  }

  protected setMode(m: Mode) {
    this.mode.set(m);
    this.copied.set(null);
  }

  protected setCategory(id: string) {
    this.category.set(id);
    const u = CATEGORIES.find((c) => c.id === id)!.units;
    this.from.set(u[0].id);
    this.to.set(u[1].id);
  }

  protected swapUnits() {
    const f = this.from();
    this.from.set(this.to());
    this.to.set(f);
  }

  protected setPw<K extends keyof PasswordOptions>(key: K, value: PasswordOptions[K]) {
    this.pw.update((o) => ({ ...o, [key]: value }));
    this.newPassword();
  }

  protected setPwLength(n: number | null) {
    if (n === null || String(n) === '') return;
    this.setPw('length', Number(n));
  }

  protected newPassword() {
    try {
      this.password.set(generatePassword(this.pw()));
      this.pwError.set(null);
    } catch (e) {
      this.password.set('');
      this.pwError.set(e instanceof PasswordError ? e.message : 'Something went wrong.');
    }
    this.copied.set(null);
  }

  protected newLorem() {
    this.loremText.set(lorem(this.loremUnit(), this.loremCount(), this.loremStart(), secureInt));
    this.copied.set(null);
  }

  protected setLoremCount(n: number | null) {
    if (n === null || String(n) === '') return;
    this.loremCount.set(Math.min(MAX_COUNT, Math.max(1, Math.floor(Number(n)) || 1)));
    this.newLorem();
  }

  protected setLoremUnit(u: LoremUnit) {
    this.loremUnit.set(u);
    this.newLorem();
  }

  protected setLoremStart(v: boolean) {
    this.loremStart.set(v);
    this.newLorem();
  }

  protected async copy(key: string, value: string) {
    await copyText(value);
    this.copied.set(key);
    setTimeout(() => this.copied.update((k) => (k === key ? null : k)), 1500);
    void this.stats.record({ tool: 'utils', converter: this.mode(), inputExt: 'txt', sizeBytes: this.mode() === 'password' ? 0 : value.length });
  }
}
