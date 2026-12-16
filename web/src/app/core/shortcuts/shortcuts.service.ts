import { Injectable, computed, signal } from '@angular/core';
import { ACTIONS, NOT_A_SHORTCUT, SHORTCUTS_KEY, comboProblem, isOnlyDefault, conflictFor, keysFor, parseOverrides, pressMatches, type Overrides } from './shortcut-keys';

/** The keys people have changed. Stored in this browser only (key morph.shortcuts) and never sent anywhere. */
@Injectable({ providedIn: 'root' })
export class Shortcuts {
  private readonly _overrides = signal<Overrides>(this.read());
  readonly overrides = this._overrides.asReadonly();
  readonly changed = computed(() => Object.keys(this._overrides()).length > 0);

  constructor() {
    // Keep other open tabs in step.
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === SHORTCUTS_KEY || e.key === null) this._overrides.set(this.read());
      });
    }
  }

  keys(id: string): readonly string[] { return keysFor(id, this._overrides()); }
  isChanged(id: string): boolean { return id in this._overrides(); }
  matches(e: KeyboardEvent, id: string): boolean { return pressMatches(e, id, this._overrides()); }

  /** Returns null when saved, or an English message saying why not. `{name}` in the message is the other action's text. */
  set(id: string, combo: string): { problem: string; other?: string } | null {
    const p = comboProblem(combo);
    if (p) return { problem: p };
    const other = conflictFor(combo, id, this._overrides());
    if (other) return { problem: 'That key is already used for: {name}', other: other.label };
    const a = ACTIONS.find((x) => x.id === id);
    if (!a) return { problem: NOT_A_SHORTCUT };
    const next = { ...this._overrides() };
    if (isOnlyDefault(a, combo)) delete next[id]; else next[id] = combo;
    this.save(next);
    return null;
  }

  reset(id: string): void {
    const next = { ...this._overrides() };
    delete next[id];
    this.save(next);
  }

  resetAll(): void { this.save({}); }

  private save(next: Overrides): void {
    this._overrides.set(next);
    try {
      if (Object.keys(next).length) localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(next));
      else localStorage.removeItem(SHORTCUTS_KEY);
    } catch { /* storage blocked: the change lasts until the page is closed */ }
  }

  private read(): Overrides {
    try { return parseOverrides(localStorage.getItem(SHORTCUTS_KEY)); } catch { return {}; }
  }
}
