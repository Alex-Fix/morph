export type CaseKind = 'camel' | 'pascal' | 'snake' | 'kebab' | 'constant' | 'title' | 'sentence' | 'upper' | 'lower' | 'slug';

/** Split text into words, breaking on spaces, punctuation, and camelCase boundaries. */
export function words(input: string): string[] {
  return (
    input
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

const cap = (w: string) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w);

export function convertCase(input: string, kind: CaseKind): string {
  if (kind === 'slug') return input.split('\n').map(slugify).join('\n');
  if (kind === 'upper') return input.toUpperCase();
  if (kind === 'lower') return input.toLowerCase();
  if (kind === 'sentence') {
    return input.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  }
  // Word-based cases are applied per line so multi-line lists keep their shape.
  return input
    .split('\n')
    .map((line) => {
      const w = words(line);
      switch (kind) {
        case 'camel': return w.map((x, i) => (i === 0 ? x.toLowerCase() : cap(x))).join('');
        case 'pascal': return w.map(cap).join('');
        case 'snake': return w.map((x) => x.toLowerCase()).join('_');
        case 'kebab': return w.map((x) => x.toLowerCase()).join('-');
        case 'constant': return w.map((x) => x.toUpperCase()).join('_');
        default: return w.map(cap).join(' ');
      }
    })
    .join('\n');
}

/** A URL-friendly version: accents removed, lower case, words joined by hyphens. */
export function slugify(input: string): string {
  // Accents come off Latin, Greek and Cyrillic letters only; marks that carry meaning in other scripts stay.
  return input.toLowerCase().replace(/['\u2019]/g, '').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd')
    .normalize('NFD').replace(/(?<=[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\p{M}+/gu, '').normalize('NFC')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-+|-+$/g, '');
}

/** Syllables in an English word, estimated. Good enough for a readability score. */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const g = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,3}/g);
  return Math.max(1, g?.length ?? 1);
}

export interface Readability { ease: number; grade: number; label: string }

/** Flesch reading ease and Flesch-Kincaid grade level. Meant for English; null when there is too little text. */
export function readability(input: string): Readability | null {
  const w = input.match(/\p{L}+(?:'\p{L}+)?/gu) ?? [];
  const sentences = (input.trim().match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? []).length;
  if (w.length < 5 || sentences === 0) return null;
  const syl = w.reduce((a, x) => a + syllables(x), 0);
  const ease = 206.835 - 1.015 * (w.length / sentences) - 84.6 * (syl / w.length);
  const grade = 0.39 * (w.length / sentences) + 11.8 * (syl / w.length) - 15.59;
  const label = ease >= 90 ? 'Very easy' : ease >= 70 ? 'Easy' : ease >= 60 ? 'Plain English' : ease >= 50 ? 'Fairly hard' : ease >= 30 ? 'Hard' : 'Very hard';
  return { ease: Math.round(ease), grade: Math.max(0, Math.round(grade * 10) / 10), label };
}

export interface TextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  lines: number;
  sentences: number;
  readingMinutes: number;
  speakingMinutes: number;
  uniqueWords: number;
  paragraphs: number;
  bytes: number;
}

export function stats(input: string): TextStats {
  const trimmed = input.trim();
  const wordCount = trimmed ? (trimmed.match(/\S+/g) ?? []).length : 0;
  return {
    characters: [...input].length,
    charactersNoSpaces: [...input.replace(/\s/g, '')].length,
    words: wordCount,
    lines: input === '' ? 0 : input.split('\n').length,
    sentences: trimmed ? (trimmed.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? []).length : 0,
    readingMinutes: wordCount === 0 ? 0 : Math.max(1, Math.round(wordCount / 230)),
    speakingMinutes: wordCount === 0 ? 0 : Math.max(1, Math.round(wordCount / 130)),
    uniqueWords: new Set((trimmed.toLowerCase().match(/[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu) ?? [])).size,
    paragraphs: trimmed ? trimmed.split(/\n\s*\n/).filter((x) => x.trim()).length : 0,
    bytes: new TextEncoder().encode(input).length,
  };
}
