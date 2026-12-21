/**
 * Split SQL text into statements. Semicolons inside quotes, comments and CREATE TRIGGER bodies do not split.
 * A statement keeps its text without the final semicolon; empty ones (only comments and spaces) are dropped.
 */
export function splitStatements(sql: string): string[] {
  const out: string[] = [];
  let start = 0;
  let i = 0;
  const n = sql.length;
  let trigger = false;
  let caseDepth = 0;
  let sawBegin = false;
  let word = '';
  let hasToken = false;
  const firstWords: string[] = [];

  const push = (end: number) => {
    const text = sql.slice(start, end).trim();
    if (hasToken && text) out.push(text);
    start = end + 1;
    trigger = false;
    caseDepth = 0;
    sawBegin = false;
    hasToken = false;
    firstWords.length = 0;
  };
  const endWord = () => {
    if (!word) return;
    const w = word.toUpperCase();
    if (firstWords.length < 4) firstWords.push(w);
    if (!trigger && firstWords[0] === 'CREATE' && firstWords.slice(1, 3).includes('TRIGGER')) trigger = true;
    if (trigger) {
      if (w === 'BEGIN') sawBegin = true;
      else if (w === 'CASE') caseDepth++;
      else if (w === 'END' && caseDepth > 0) caseDepth--;
      else if (w === 'END' && sawBegin) sawBegin = false;
    }
    word = '';
  };

  while (i < n) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === '-' && next === '-') {
      endWord();
      const nl = sql.indexOf('\n', i);
      i = nl < 0 ? n : nl + 1;
    } else if (c === '/' && next === '*') {
      endWord();
      const e = sql.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
    } else if (c === "'" || c === '"' || c === '`' || c === '[') {
      endWord();
      hasToken = true;
      const close = c === '[' ? ']' : c;
      i++;
      while (i < n) {
        if (sql[i] === close) {
          if (close !== ']' && sql[i + 1] === close) i += 2; // doubled quote
          else break;
        } else i++;
      }
      i++;
    } else if (c === ';') {
      endWord();
      if (trigger && sawBegin) i++; // inside a trigger body
      else {
        push(i);
        i++;
      }
    } else if (/[A-Za-z0-9_$]/.test(c) || c.charCodeAt(0) > 127) {
      word += c;
      hasToken = true;
      i++;
    } else {
      endWord();
      if (!/\s/.test(c)) hasToken = true;
      i++;
    }
  }
  endWord();
  push(n);
  return out;
}

/** True when the text starts with a keyword that only reads (used for the "can change data" hint). */
export function looksReadOnly(statement: string): boolean {
  const first = /^(?:\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)*([A-Za-z]+)/.exec(statement)?.[1]?.toUpperCase();
  return first === 'SELECT' || first === 'EXPLAIN' || first === 'WITH' || first === 'VALUES';
}
