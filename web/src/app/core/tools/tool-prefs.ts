import { Injectable, computed, signal } from '@angular/core';
import { TOOLS } from './tool-registry';

export const FAVORITES_KEY = 'morph.favorites';
export const RECENT_KEY = 'morph.recent';
export const MAX_FAVORITES = 24;
export const MAX_RECENT = 6;

/** Reads a stored list of tool ids, dropping anything unknown, duplicated or over the limit. */
export function parseIds(raw: string | null, valid: ReadonlySet<string>, max: number): string[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: string[] = [];
  for (const v of data) if (typeof v === 'string' && valid.has(v) && !out.includes(v)) out.push(v);
  return out.slice(0, max);
}

/** Adds the id, or removes it when it is already there. At the limit a new id is not added. */
export function toggleId(list: readonly string[], id: string, max: number): string[] {
  if (list.includes(id)) return list.filter((x) => x !== id);
  return list.length >= max ? [...list] : [...list, id];
}

/** Puts the id first, removing an earlier mention and keeping only the newest `max`. */
export function pushRecent(list: readonly string[], id: string, max: number): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, max);
}

/** The URL's first path segment, which is the tool id for a tool page. */
export function toolIdFromUrl(url: string): string {
  return url.split(/[?#]/)[0].split('/')[1] ?? '';
}

const VALID: ReadonlySet<string> = new Set(TOOLS.filter((t) => t.ready).map((t) => t.id));

function read(key: string, max: number): string[] {
  try {
    return parseIds(localStorage.getItem(key), VALID, max);
  } catch {
    return [];
  }
}

function write(key: string, value: readonly string[]) {
  try {
    if (value.length) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    /* storage is full or blocked: the lists then last until the page closes */
  }
}

/** Favorite and recently used tools. Kept only in this browser; never sent anywhere. */
@Injectable({ providedIn: 'root' })
export class ToolPrefs {
  readonly favorites = signal<string[]>(read(FAVORITES_KEY, MAX_FAVORITES));
  readonly recent = signal<string[]>(read(RECENT_KEY, MAX_RECENT));
  readonly favoriteSet = computed(() => new Set(this.favorites()));
  readonly atLimit = computed(() => this.favorites().length >= MAX_FAVORITES);

  constructor() {
    // Another tab changed the lists: follow it.
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === FAVORITES_KEY || e.key === null) this.favorites.set(read(FAVORITES_KEY, MAX_FAVORITES));
        if (e.key === RECENT_KEY || e.key === null) this.recent.set(read(RECENT_KEY, MAX_RECENT));
      });
    }
  }

  isFavorite(id: string): boolean {
    return this.favoriteSet().has(id);
  }

  toggleFavorite(id: string) {
    if (!VALID.has(id)) return;
    const next = toggleId(this.favorites(), id, MAX_FAVORITES);
    this.favorites.set(next);
    write(FAVORITES_KEY, next);
  }

  visit(id: string) {
    if (!VALID.has(id)) return;
    const next = pushRecent(this.recent(), id, MAX_RECENT);
    if (next.join() === this.recent().join()) return;
    this.recent.set(next);
    write(RECENT_KEY, next);
  }

  /** Forgets the recently used list. */
  clearRecent() {
    this.recent.set([]);
    write(RECENT_KEY, []);
  }
}
