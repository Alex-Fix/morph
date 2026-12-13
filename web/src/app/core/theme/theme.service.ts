import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';

export type ThemeChoice = 'auto' | 'light' | 'dark' | 'midnight' | 'paper' | 'forest';
export const THEME_KEY = 'morph.theme';

export interface ThemeInfo {
  readonly id: ThemeChoice;
  readonly label: string;
  /** Page background and accent, for the picker swatch and the browser toolbar color. Auto has none. */
  readonly bg?: string;
  readonly accent?: string;
}

/** Keep in step with the palettes in styles.scss and the allow-list in the inline script in index.html. */
export const THEMES: readonly ThemeInfo[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'light', label: 'Light', bg: '#f5f5f7', accent: '#0066cc' },
  { id: 'dark', label: 'Dark', bg: '#000000', accent: '#4da3ff' },
  { id: 'midnight', label: 'Midnight', bg: '#000000', accent: '#a78bfa' },
  { id: 'paper', label: 'Paper', bg: '#f1e7cf', accent: '#8f4a0f' },
  { id: 'forest', label: 'Forest', bg: '#0b130f', accent: '#5fd19a' },
];
const CHOICES: readonly ThemeChoice[] = THEMES.map((t) => t.id);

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
    this.paintToolbar(THEMES.find((t) => t.id === choice)?.bg);
  }

  /** Match the browser toolbar to the theme. Auto goes back to the light/dark pair declared in index.html. */
  private paintToolbar(bg?: string): void {
    for (const meta of Array.from(this.root.ownerDocument.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))) {
      const original = (meta.dataset['auto'] ??= meta.content);
      meta.content = bg ?? original;
    }
  }
}
