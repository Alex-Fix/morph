import { Injectable, signal } from '@angular/core';

/** What `Handoff`, `FileHandoff` and `watchIntake` have in common: they mark it, and the language offer reads it. */
@Injectable({ providedIn: 'root' })
export class Intake {
  /** A file or text has come in since the page was loaded, which loading the page again would lose. */
  readonly used = signal(false);
}
