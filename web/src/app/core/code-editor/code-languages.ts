import type { LanguageSupport } from '@codemirror/language';

/**
 * The languages the code editor knows. Each pack is its own `import()`, so it loads only when an editor uses it. Only
 * packs that a tool uses are listed: every emitted chunk is prefetched by the service worker.
 */
export type CodeLanguage = 'python' | 'sql' | 'javascript' | 'csharp' | 'python-traceback';

export const CODE_LANGUAGES: readonly CodeLanguage[] = ['python', 'sql', 'javascript', 'csharp', 'python-traceback'];

/** Spaces per indent step (PEP 8 for Python, the .NET style for C#, the common 2 for JavaScript and SQL). */
export function indentWidth(lang: CodeLanguage): number {
  return lang === 'sql' || lang === 'javascript' ? 2 : 4;
}

/** Loads a language pack. A LanguageSupport is a CodeMirror extension and carries the parser for read-only views. */
export function loadLanguage(lang: CodeLanguage): Promise<LanguageSupport> {
  switch (lang) {
    case 'python':
      return import('@codemirror/lang-python').then((m) => m.python());
    case 'sql':
      return import('@codemirror/lang-sql').then((m) => m.sql({ dialect: m.SQLite }));
    case 'javascript':
      return import('@codemirror/lang-javascript').then((m) => m.javascript());
    case 'csharp':
      return Promise.all([import('@codemirror/language'), import('./csharp-mode')]).then(
        ([l, m]) => new l.LanguageSupport(l.StreamLanguage.define(m.csharp)),
      );
    case 'python-traceback':
      return Promise.all([import('@codemirror/language'), import('./python-traceback')]).then(
        ([l, t]) => new l.LanguageSupport(l.StreamLanguage.define(t.tracebackParser)),
      );
  }
}
