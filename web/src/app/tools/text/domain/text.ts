export type CaseKind = 'camel' | 'pascal' | 'snake' | 'kebab' | 'constant' | 'title' | 'sentence' | 'upper' | 'lower';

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

export interface TextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  lines: number;
  sentences: number;
  readingMinutes: number;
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
  };
}
