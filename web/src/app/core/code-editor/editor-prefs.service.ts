import { Injectable, signal } from '@angular/core';
import { EDITOR_PREFS_KEY, EditorPrefsValue, readEditorPrefs, serializeEditorPrefs } from './editor-prefs';

/**
 * Wrap and plain mode for every code editor in Morph. Read once; written only when the visitor presses a toggle, so the
 * key is never created for people who do not touch them. When storage is blocked the toggles work for this page view.
 * Other tabs pick up a change on their next load (no storage-event sync, by design).
 */
@Injectable({ providedIn: 'root' })
export class EditorPrefs {
  private readonly initial = read();
  readonly wrap = signal(this.initial.wrap);
  readonly plain = signal(this.initial.plain);

  setWrap(on: boolean): void {
    this.wrap.set(on);
    this.save();
  }

  setPlain(on: boolean): void {
    this.plain.set(on);
    this.save();
  }

  private save(): void {
    const value: EditorPrefsValue = { wrap: this.wrap(), plain: this.plain() };
    try {
      localStorage.setItem(EDITOR_PREFS_KEY, serializeEditorPrefs(value));
    } catch {
      /* storage unavailable: the choice applies to this page view only */
    }
  }
}

function read(): EditorPrefsValue {
  try {
    return readEditorPrefs(localStorage.getItem(EDITOR_PREFS_KEY));
  } catch {
    return readEditorPrefs(null);
  }
}
