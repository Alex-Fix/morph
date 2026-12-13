import { ToolError } from '../../../core/tool-runner/tool-runner';

export type Language = 'sql' | 'html' | 'css';
export interface FormatOptions {
  language: Language;
  indent: 2 | 4 | 'tab';
  dialect: string;
  keywordCase: 'upper' | 'lower' | 'preserve';
  cssFlavor: 'css' | 'scss' | 'less';
}

export const MAX_CHARS = 200_000;
export const DIALECTS: readonly { id: string; label: string }[] = [
  { id: 'sql', label: 'Standard SQL' }, { id: 'postgresql', label: 'PostgreSQL' }, { id: 'mysql', label: 'MySQL' },
  { id: 'mariadb', label: 'MariaDB' }, { id: 'sqlite', label: 'SQLite' }, { id: 'transactsql', label: 'SQL Server' },
  { id: 'plsql', label: 'Oracle' }, { id: 'bigquery', label: 'BigQuery' },
];

/** The formatting libraries are large, so each one is loaded only when its language is first used. */
export async function formatCode(code: string, o: FormatOptions): Promise<string> {
  if (code.length > MAX_CHARS) throw new ToolError('That is too long for this page (limit 200,000 characters).', 'too_large');
  if (o.language === 'sql' && hasOpenComment(code)) throw new ToolError('A /* comment is never closed with */.', 'format_failed');
  try {
    if (o.language === 'sql') {
      const { format } = await import('sql-formatter');
      return format(code, {
        language: o.dialect as 'sql',
        tabWidth: o.indent === 'tab' ? 4 : o.indent,
        useTabs: o.indent === 'tab',
        keywordCase: o.keywordCase,
      });
    }
    const prettier = await import('prettier/standalone');
    const common = { tabWidth: o.indent === 'tab' ? 4 : o.indent, useTabs: o.indent === 'tab' };
    if (o.language === 'css') {
      const postcss = await import('prettier/plugins/postcss');
      return await prettier.format(code, { ...common, parser: o.cssFlavor, plugins: [postcss.default ?? postcss] });
    }
    const [html, postcss] = await Promise.all([import('prettier/plugins/html'), import('prettier/plugins/postcss')]);
    return await prettier.format(code, { ...common, parser: 'html', plugins: [html.default ?? html, postcss.default ?? postcss] });
  } catch (e) {
    if (e instanceof ToolError) throw e;
    let msg = e instanceof Error ? e.message.split('\n')[0].replace(/^\w*SyntaxError:\s*/, '') : '';
    if (/Unexpected PostCSS node type/i.test(msg)) msg = 'this is not valid CSS';
    throw new ToolError(msg ? `Could not format this: ${msg}` : 'Could not format this.', 'format_failed');
  }
}

/** True when a block comment is opened but never closed (strings are skipped first). */
function hasOpenComment(sql: string): boolean {
  const rest = sql.replace(/'(?:[^']|'')*'/g, "''").replace(/\/\*[\s\S]*?\*\//g, '');
  return rest.includes('/*');
}
