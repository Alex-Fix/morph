import { Injectable, computed, inject, signal } from '@angular/core';
import { Handoff } from '../handoff/handoff';
import { Entered } from '../handoff/enter-tool';
import { I18n } from '../i18n/i18n.service';
import type { Conversion } from './units';

/** What a search box shows for "10 km in miles". */
export interface UnitAnswer { text: string; conversion: Conversion }

/** Only a text that starts with a number can be an amount. */
const AMOUNT = /^\s*[-+−–]?\s?[.,]?\d/;

/**
 * Answers for amounts typed in a search box. The units and their words are loaded with the first digit, because most searches have none.
 * What is typed stays in memory; the converter gets only fixed unit names and the number.
 */
@Injectable({ providedIn: 'root' })
export class UnitAnswers {
  private readonly i18n = inject(I18n);
  private readonly handoff = inject(Handoff);
  private readonly code = signal<typeof import('./conversion') | null>(null);
  private loading: Promise<void> | null = null;
  private readonly words = computed(() => this.code()?.unitWords((x) => this.i18n.t(x)));

  /** The same text gives the same object, which a failed try to open it is remembered by. */
  private last: { query: string; words: object; answer: UnitAnswer | null } | null = null;

  /** Null when this is no amount, and until the units are there: then a signal changes and the answer follows. */
  answer(query: string): UnitAnswer | null {
    if (!AMOUNT.test(query)) return null;
    const words = this.words();
    if (!words) { void this.load(); return null; }
    const code = this.code()!;
    if (this.last?.query === query && this.last.words === words) return this.last.answer;
    const conversion = code.parseConversion(query, words, this.i18n.shown());
    const answer = conversion && { text: code.answerText(conversion, (x) => this.i18n.t(x)), conversion };
    this.last = { query, words, answer };
    return answer;
  }

  /** For Enter: the units, when this may be an amount and they are still on their way. Else null. */
  pending(query: string): Promise<void> | null {
    return AMOUNT.test(query) && !this.code() ? this.load() : null;
  }

  /** Without the units (offline before they were saved) the search works as if there were no answer. The next digit tries again. */
  private load(): Promise<void> {
    return (this.loading ??= import('./conversion').then((m) => this.code.set(m), () => undefined).finally(() => { this.loading = null; }));
  }

  /** Opens the converter filled in. The amount goes there in memory, not in the address. */
  open(a: UnitAnswer): Promise<Entered> {
    return this.handoff.deliver(this.code()!.conversionText(a.conversion), { tool: 'utils', mode: 'units' });
  }
}
