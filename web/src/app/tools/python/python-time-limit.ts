/** The time limits the page offers. A run is stopped (the worker is terminated) when it takes longer. 'off' only stops with the Stop button. */
export const TIME_LIMITS = [
  { id: '5', seconds: 5, label: '5 seconds' },
  { id: '10', seconds: 10, label: '10 seconds' },
  { id: '30', seconds: 30, label: '30 seconds' },
  { id: '60', seconds: 60, label: '1 minute' },
  { id: '300', seconds: 300, label: '5 minutes' },
  { id: 'off', seconds: 0, label: 'No limit' },
] as const;

export const DEFAULT_TIME_LIMIT = '30';

export type TimeLimitId = (typeof TIME_LIMITS)[number]['id'];

/** The limit in milliseconds for a choice from the page; 0 means no limit. Anything unknown falls back to the default (30 s). */
export function parseTimeLimit(value: unknown): number {
  const id = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim().toLowerCase() : '';
  const hit = TIME_LIMITS.find((l) => l.id === id) ?? TIME_LIMITS.find((l) => l.id === DEFAULT_TIME_LIMIT)!;
  return hit.seconds * 1000;
}
