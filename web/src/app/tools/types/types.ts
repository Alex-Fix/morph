import { emit, DEFAULT_OPTIONS, Lang, TypeOptions } from './emitters';
import { inferSamples, MAX_INPUT, parseSamples, TypesError } from './infer';

export { TypesError, MAX_INPUT } from './infer';
export { DEFAULT_OPTIONS, LANGS } from './emitters';
export type { Lang, TypeOptions } from './emitters';

/** Deep-merges the given options over the defaults, so callers only name what they change. */
export function withDefaults(o: Partial<TypeOptions> & { lang: Lang }): TypeOptions {
  return {
    ...DEFAULT_OPTIONS,
    ...o,
    ts: { ...DEFAULT_OPTIONS.ts, ...o.ts },
    csharp: { ...DEFAULT_OPTIONS.csharp, ...o.csharp },
    go: { ...DEFAULT_OPTIONS.go, ...o.go },
    python: { ...DEFAULT_OPTIONS.python, ...o.python },
    java: { ...DEFAULT_OPTIONS.java, ...o.java },
  };
}

/** Generates declarations from a JSON sample (or several, one per line). */
export function generate(source: string, options: Partial<TypeOptions> & { lang: Lang }): string {
  if (source.trim() === '') throw new TypesError('Paste some JSON to begin.');
  if (source.length > MAX_INPUT) throw new TypesError(`Input is too large (limit ${MAX_INPUT.toLocaleString('en')} characters).`);
  const o = withDefaults(options);
  const root = inferSamples(parseSamples(source), o.detect);
  return emit(root, { ...o, rootName: /[A-Za-z0-9]/.test(o.rootName) ? o.rootName : 'Root' });
}

/** Original entry point, kept for the existing callers and tests: TypeScript or C# with default options. */
export function jsonToTypes(source: string, lang: Lang, rootName = 'Root'): string {
  return generate(source, { lang, rootName });
}
