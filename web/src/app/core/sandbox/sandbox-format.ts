/** Sizes and times for the screen (numbers only; the page adds the words). */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

/** 0.12, 3.4, 75: the number of seconds as shown. */
export function secondsNumber(ms: number): string {
  const s = ms / 1000;
  return s < 10 ? (s < 0.1 ? s.toFixed(2) : s.toFixed(1)) : String(Math.round(s));
}

/** "0.12 s", "3.4 s", "75 s". `unit` puts the number into the language's own unit ("{n} с"). */
export function formatSeconds(ms: number, unit: (n: string) => string = (n) => `${n} s`): string {
  return unit(secondsNumber(ms));
}
