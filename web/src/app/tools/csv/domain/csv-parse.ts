import { ToolError } from '../../../core/tool-runner/tool-runner';

export interface CsvJob { text: string }
export interface CsvResult { headers: string[]; rows: string[][]; delimiter: string; inputBytes: number }

const DELIMITERS = [',', ';', '\t', '|'];

/** Pick the delimiter that appears most in the first line, outside quotes. */
export function detectDelimiter(text: string): string {
  const counts = new Map(DELIMITERS.map((d) => [d, 0]));
  let inQuotes = false;
  for (const ch of text.slice(0, 5000)) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break;
    else if (!inQuotes && counts.has(ch)) counts.set(ch, counts.get(ch)! + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][1] > 0
    ? [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
    : ',';
}

export function parseCsv(job: CsvJob): CsvResult {
  let text = job.text.charCodeAt(0) === 0xfeff ? job.text.slice(1) : job.text;
  if (text.trim() === '') throw new ToolError('The file is empty.', 'empty_file');
  const delimiter = detectDelimiter(text);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const n = text.length;

  for (let i = 0; i < n; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"' && field === '') inQuotes = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += ch;
  }
  if (inQuotes) throw new ToolError('A quoted value is never closed.', 'unclosed_quote');
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row); }

  const headers = rows.shift() ?? [];
  return { headers, rows, delimiter, inputBytes: new TextEncoder().encode(job.text).length };
}
