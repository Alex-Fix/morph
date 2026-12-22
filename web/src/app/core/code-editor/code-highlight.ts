import type { Tree } from '@lezer/common';
import { highlightCode, tagHighlighter, tags } from '@lezer/highlight';
import { CodeLanguage, loadLanguage } from './code-languages';

/**
 * Syntax tags to Morph's eight token classes. The colours are CSS variables per theme (styles.scss), applied in
 * code-tokens.scss, so a theme switch needs no JavaScript. Plain text, operators and punctuation keep the text colour.
 */
export const codeHighlighter = tagHighlighter([
  { tag: [tags.keyword, tags.modifier, tags.bool, tags.null, tags.atom, tags.self], class: 'tok-keyword' },
  { tag: [tags.string, tags.character, tags.regexp, tags.escape, tags.special(tags.string)], class: 'tok-string' },
  { tag: [tags.number], class: 'tok-number' },
  { tag: [tags.comment], class: 'tok-comment' },
  { tag: [tags.typeName, tags.className, tags.namespace], class: 'tok-type' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.standard(tags.name), tags.macroName], class: 'tok-function' },
  { tag: [tags.meta, tags.annotation, tags.processingInstruction, tags.special(tags.name)], class: 'tok-meta' },
  { tag: [tags.invalid], class: 'tok-invalid' },
]);

/** One run of text and its token class ('' for plain). */
export interface CodePart {
  readonly text: string;
  readonly cls: string;
}

/** Splits code into runs for the read-only view. Line breaks are kept as text, so the result joins back to the input. */
export function highlightParts(code: string, parser: { parse(input: string): Tree }): CodePart[] {
  const parts: CodePart[] = [];
  highlightCode(
    code,
    parser.parse(code),
    codeHighlighter,
    (text, cls) => {
      const last = parts[parts.length - 1];
      if (last && last.cls === cls) parts[parts.length - 1] = { text: last.text + text, cls };
      else parts.push({ text, cls });
    },
    () => {
      const last = parts[parts.length - 1];
      if (last && last.cls === '') parts[parts.length - 1] = { text: last.text + '\n', cls: '' };
      else parts.push({ text: '\n', cls: '' });
    },
  );
  return parts;
}

/** Loads the language, then highlights. */
export async function highlight(code: string, lang: CodeLanguage): Promise<CodePart[]> {
  const support = await loadLanguage(lang);
  return highlightParts(code, support.language.parser);
}
