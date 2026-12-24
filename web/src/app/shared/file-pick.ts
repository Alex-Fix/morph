import { inject, signal } from '@angular/core';
import { FileCheck, OVERTAKEN } from '../core/files/file-check';
import { rejectedFileText } from '../core/files/rejected-file';
import { fileProblemText } from '../core/files/text-file';
import { I18n } from '../core/i18n/i18n.service';
import { resultView } from './result-view';

/**
 * Opening a file in a tool that works on text: the state for a compact `<app-file-drop>`. A file that is refused changes nothing
 * but the message. Create it in a field initializer of the page.
 */
export class FilePick {
  readonly check = new FileCheck();
  /** The last file that opened. For the screen only. */
  readonly name = signal<string | null>(null);
  /** Why the last file was not opened. */
  readonly rejected = signal<string | null>(null);
  private readonly i18n = inject(I18n);
  private readonly errors = resultView();

  /** `read` checks the file and throws a `FileProblem`. `use` puts it on the page, or gives false when the person said no. */
  async open<T>(file: File, read: (file: File) => Promise<T>, use: (value: T) => boolean | void): Promise<void> {
    this.errors.start();
    this.rejected.set(null);
    let value: T | typeof OVERTAKEN;
    try {
      value = await this.check.check(() => read(file));
    } catch (e) {
      this.rejected.set(rejectedFileText(this.i18n, file.name, fileProblemText(this.i18n, e)));
      this.errors.error();
      return;
    }
    if (value === OVERTAKEN) return;
    this.errors.cancel();
    if (use(value) === false) this.check.cancel(); // nothing opened, so nothing is announced
    else this.name.set(file.name);
  }

  /** Something else is on the page now, such as another mode: a file that is still being read no longer counts. */
  reset(): void {
    this.check.cancel();
    this.rejected.set(null);
    this.name.set(null);
  }
}
