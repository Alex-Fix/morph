/** Builders for the statements the page makes itself. Names are quoted; values always go through bound parameters. */

/** Quote an identifier: "a ""b""" . A NUL cannot be part of a name. */
export function quoteIdent(name: string): string {
  return `"${name.replace(/\u0000/g, '').replace(/"/g, '""')}"`;
}

/** Quote a string literal (only for display and tests; the page binds values instead). */
export function quoteString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export interface BrowseQuery {
  table: string;
  columns: readonly string[];
  /** The hidden row key columns to select first (empty for views). */
  keySelect: readonly string[];
  /** Added after the sort column so pages do not repeat or skip rows with equal values (the row key; empty for views). */
  tieBreak?: readonly string[];
  filter: string;
  sort?: { column: string; dir: 'asc' | 'desc' } | null;
  limit: number;
  offset: number;
}

/** Escape LIKE wildcards so the filter matches text literally (ESCAPE '\'). */
export function likePattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

function whereClause(columns: readonly string[], filter: string): { sql: string; params: string[] } {
  const f = filter.trim();
  if (!f || columns.length === 0) return { sql: '', params: [] };
  const pattern = likePattern(f);
  const parts = columns.map((c) => `CAST(${quoteIdent(c)} AS TEXT) LIKE ? ESCAPE '\\'`);
  return { sql: ` WHERE ${parts.join(' OR ')}`, params: columns.map(() => pattern) };
}

export function buildCount(q: Pick<BrowseQuery, 'table' | 'columns' | 'filter'>): { sql: string; params: string[] } {
  const w = whereClause(q.columns, q.filter);
  return { sql: `SELECT count(*) FROM ${quoteIdent(q.table)}${w.sql}`, params: w.params };
}

export function buildBrowse(q: BrowseQuery): { sql: string; params: (string | number)[] } {
  const w = whereClause(q.columns, q.filter);
  const select = [...q.keySelect, ...q.columns.map(quoteIdent)].join(', ');
  const order = q.sort && q.columns.includes(q.sort.column) ? ` ORDER BY ${[`${quoteIdent(q.sort.column)} ${q.sort.dir === 'desc' ? 'DESC' : 'ASC'}`, ...(q.tieBreak ?? [])].join(', ')}` : '';
  return {
    sql: `SELECT ${select} FROM ${quoteIdent(q.table)}${w.sql}${order} LIMIT ? OFFSET ?`,
    params: [...w.params, q.limit, q.offset],
  };
}

export interface RowKey { columns: readonly string[]; /** True when the key is the SQLite rowid. */ rowid: boolean; alias?: string }

/** `WHERE rowid = ?` or `WHERE "a" = ? AND "b" = ?`. */
export function keyWhere(key: RowKey): string {
  return key.rowid ? `${key.alias ?? 'rowid'} = ?` : key.columns.map((c) => `${quoteIdent(c)} = ?`).join(' AND ');
}

export function buildUpdate(table: string, column: string, key: RowKey): string {
  return `UPDATE ${quoteIdent(table)} SET ${quoteIdent(column)} = ? WHERE ${keyWhere(key)}`;
}

export function buildDelete(table: string, key: RowKey): string {
  return `DELETE FROM ${quoteIdent(table)} WHERE ${keyWhere(key)}`;
}

/** An insert for the columns that have a value; none at all uses the defaults. */
export function buildInsert(table: string, columns: readonly string[]): string {
  if (columns.length === 0) return `INSERT INTO ${quoteIdent(table)} DEFAULT VALUES`;
  return `INSERT INTO ${quoteIdent(table)} (${columns.map(quoteIdent).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
}

export function buildCreateTable(table: string, columns: readonly { name: string; type: string }[]): string {
  return `CREATE TABLE ${quoteIdent(table)} (${columns.map((c) => `${quoteIdent(c.name)} ${c.type}`).join(', ')})`;
}
