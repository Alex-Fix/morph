export class RegexError extends Error {}

export interface RegexJob { pattern: string; flags: string; text: string }

export interface Match { index: number; text: string; groups: string[] }
export interface RegexResult { matches: Match[]; truncated: boolean }

export const MAX_MATCHES = 500;
export const MAX_INPUT = 100_000;

export function runRegex(pattern: string, flags: string, text: string): RegexResult {
  if (pattern === '') return { matches: [], truncated: false };
  if (text.length > MAX_INPUT) throw new RegexError(`Test text is too long (limit ${MAX_INPUT.toLocaleString('en')} characters).`);
  let re: RegExp;
  try {
    re = new RegExp(pattern, [...new Set((flags + 'g').split(''))].join(''));
  } catch (e) {
    throw new RegexError(e instanceof Error ? e.message.replace(/^Invalid regular expression: /, '') : 'Invalid pattern.');
  }
  const matches: Match[] = [];
  let truncated = false;
  for (const m of text.matchAll(re)) {
    if (matches.length >= MAX_MATCHES) { truncated = true; break; }
    matches.push({ index: m.index ?? 0, text: m[0], groups: m.slice(1).map((g) => g ?? '') });
  }
  return { matches, truncated };
}

export function validFlags(flags: string): string {
  return [...new Set(flags.split(''))].filter((f) => 'imsu'.includes(f)).join('');
}
