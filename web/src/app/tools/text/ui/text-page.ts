import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { copyText } from '../../../core/platform/clipboard';
import { StatsService } from '../../../core/stats/stats.service';
import { DiffError, diffLines, summary } from '../domain/diff';
import { RegexError, runRegex, validFlags } from '../domain/regex';
import { CaseKind, convertCase, stats } from '../domain/text';

type Mode = 'diff' | 'regex' | 'case' | 'count';

@Component({
  selector: 'app-text-page',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './text-page.html',
  styleUrl: './text-page.scss',
})
export class TextPage {
  private readonly stats = inject(StatsService);

  protected readonly modes: readonly { id: Mode; label: string }[] = [
    { id: 'diff', label: 'Diff' },
    { id: 'regex', label: 'Regex' },
    { id: 'case', label: 'Case' },
    { id: 'count', label: 'Count' },
  ];
  protected readonly cases: readonly { id: CaseKind; label: string }[] = [
    { id: 'camel', label: 'camelCase' },
    { id: 'pascal', label: 'PascalCase' },
    { id: 'snake', label: 'snake_case' },
    { id: 'kebab', label: 'kebab-case' },
    { id: 'constant', label: 'CONSTANT_CASE' },
    { id: 'title', label: 'Title Case' },
    { id: 'sentence', label: 'Sentence case' },
    { id: 'upper', label: 'UPPER' },
    { id: 'lower', label: 'lower' },
  ];

  protected readonly mode = signal<Mode>('diff');
  protected readonly copied = signal(false);

  // diff
  protected readonly left = signal('');
  protected readonly right = signal('');
  protected readonly diff = computed(() => {
    try {
      const lines = diffLines(this.left(), this.right());
      return { lines, ...summary(lines), error: null as string | null };
    } catch (e) {
      return { lines: [], added: 0, removed: 0, error: e instanceof DiffError ? e.message : 'Something went wrong.' };
    }
  });

  // regex
  protected readonly pattern = signal('');
  protected readonly flags = signal('');
  protected readonly sample = signal('');
  protected readonly regex = computed(() => {
    try {
      return { ...runRegex(this.pattern(), this.flags(), this.sample()), error: null as string | null };
    } catch (e) {
      return { matches: [], truncated: false, error: e instanceof RegexError ? e.message : 'Something went wrong.' };
    }
  });

  // case + count share one text box
  protected readonly text = signal('');
  protected readonly kind = signal<CaseKind>('camel');
  protected readonly converted = computed(() => convertCase(this.text(), this.kind()));
  protected readonly counts = computed(() => stats(this.text()));

  protected setFlag(f: string, on: boolean) {
    const cur = this.flags().split('').filter((x) => x !== f);
    this.flags.set(validFlags((on ? [...cur, f] : cur).join('')));
  }

  protected hasFlag(f: string) {
    return this.flags().includes(f);
  }

  protected setMode(m: Mode) {
    this.mode.set(m);
    this.copied.set(false);
  }

  protected async copy(value: string) {
    await copyText(value);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
    void this.stats.record({ tool: 'text', converter: this.mode(), inputExt: 'txt', sizeBytes: value.length });
  }
}
