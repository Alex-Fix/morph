import { ChangeDetectionStrategy, Component, effect, input, signal } from '@angular/core';
import type { CodePart } from './code-highlight';
import type { CodeLanguage } from './code-languages';

/** Above this, the text is shown plain: highlighting is only an aid and must never slow the page down. */
export const MAX_VIEW_CHARS = 20_000;

/**
 * Read-only highlighted text, rendered as spans inside the parent's own `<pre>` (so it can sit in an output log). The
 * highlighter loads lazily; until then, above 20,000 characters, or if it fails, the text shows plain. Text is rendered
 * by interpolation only, never innerHTML.
 */
@Component({
  selector: 'app-code-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '@if (parts(); as ps) {@for (p of ps; track $index) {<span [class]="p.cls">{{ p.text }}</span>}} @else {<span>{{ code() }}</span>}',
  host: { translate: 'no', '[class.code-traceback]': "language() === 'python-traceback'" },
})
export class CodeView {
  readonly code = input.required<string>();
  readonly language = input.required<CodeLanguage>();

  protected readonly parts = signal<readonly CodePart[] | null>(null);
  private token = 0;

  constructor() {
    effect(() => {
      const code = this.code();
      const lang = this.language();
      const token = ++this.token;
      this.parts.set(null);
      if (!code || code.length > MAX_VIEW_CHARS) return;
      import('./code-highlight')
        .then((m) => m.highlight(code, lang))
        .then(
          (ps) => {
            if (token === this.token) this.parts.set(ps);
          },
          () => undefined,
        );
    });
  }
}
