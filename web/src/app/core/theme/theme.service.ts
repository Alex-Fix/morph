import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';

export type ThemeChoice = 'auto' | 'light' | 'dark';
export const THEME_KEY = 'morph.theme';
const CHOICES: readonly ThemeChoice[] = ['auto', 'light', 'dark'];

export function parseTheme(value: string | null): ThemeChoice {
  return CHOICES.includes(value as ThemeChoice) ? (value as ThemeChoice) : 'auto';
}

/** Light, dark or follow the device. Stored on this device only. index.html applies it before first paint. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly root = inject(DOCUMENT).documentElement;
  private readonly _choice = signal<ThemeChoice>(this.read());
  readonly choice = this._choice.asReadonly();

  constructor() {
    this.apply(this._choice());
    // Keep other open tabs in step.
    const win = this.root.ownerDocument.defaultView;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== THEME_KEY) return;
      const next = parseTheme(e.newValue);
      this._choice.set(next);
      this.apply(next);
    };
    win?.addEventListener('storage', onStorage);
    inject(DestroyRef).onDestroy(() => win?.removeEventListener('storage', onStorage));
  }

  set(choice: ThemeChoice): void {
    this._choice.set(choice);
    try {
      if (choice === 'auto') localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, choice);
    } catch {
      /* storage unavailable: applies for this session only */
    }
    this.apply(choice);
  }

  private read(): ThemeChoice {
    try {
      return parseTheme(localStorage.getItem(THEME_KEY));
    } catch {
      return 'auto';
    }
  }

  private apply(choice: ThemeChoice): void {
    if (choice === 'auto') this.root.removeAttribute('data-theme');
    else this.root.setAttribute('data-theme', choice);
  }
}
