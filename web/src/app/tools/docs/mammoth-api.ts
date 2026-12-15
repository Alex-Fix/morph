/**
 * mammoth is CommonJS. Once bundled for the browser, `import('mammoth')` gives a namespace whose API sits on
 * `default`; in Node (the unit tests) the API sits on the namespace itself. Using the wrong one makes every
 * .docx fail with "not a function", so both shapes are handled here and checked by `npm run check:docx`.
 */
export function mammothApi<T extends object>(ns: T): T {
  const d = (ns as { default?: unknown }).default;
  return (d && typeof d === 'object' ? d : ns) as T;
}
