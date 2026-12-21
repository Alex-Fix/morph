import type sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { buildBrowse, buildCount, buildCreateTable, buildDelete, buildInsert, buildUpdate, quoteIdent, RowKey } from './sql-build';
import { splitStatements } from './sql-split';
import { prepareCsv } from './sqlite-csv';
import { toCsv, toJson } from './sqlite-export';
import { Cell, ColumnInfo, ERR, IndexInfo, LIMITS, Schema, SchemaObject, SqliteError } from './sqlite-model';
import { ExportValue, toCell, toExport } from './sqlite-values';

export type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>;
type Db = InstanceType<Sqlite3['oo1']['DB']>;

export interface BrowseRequest {
  table: string;
  page: number;
  filter: string;
  sort: { column: string; dir: 'asc' | 'desc' } | null;
}
export interface BrowseResult {
  columns: ColumnInfo[];
  rows: Cell[][];
  /** The row key of each row (rowid or primary key values), or null when the table cannot be edited. */
  keys: unknown[][] | null;
  total: number;
  page: number;
  editable: boolean;
}
export interface RunResult {
  ok: boolean;
  /** SQLite's message for a failed statement. It is shown on screen only. */
  error?: string;
  /** 1-based number of the failed statement and how many there were. */
  failedAt?: number;
  statements: number;
  /** Rows changed by INSERT, UPDATE and DELETE (including triggers). */
  changes: number;
  ms: number;
  grid: { columns: string[]; rows: Cell[][] } | null;
  /** Rows the statement produced (counted up to the capture limit). */
  totalRows: number;
  /** More rows exist than are shown. */
  shownLimited: boolean;
  /** The export holds fewer rows than the statement produced. */
  exportLimited: boolean;
  changed: boolean;
}

type ExportFormat = 'csv' | 'json';
export interface CsvOptions {
  /** Neutralise text that starts like a spreadsheet formula (= + - @). */
  protect?: boolean;
  /** Start the file with a byte order mark, which older Excel needs to read UTF-8. */
  bom?: boolean;
}

function csvText(grid: { columns: readonly string[]; rows: readonly (readonly ExportValue[])[] }, o: CsvOptions): string {
  return (o.bom ? '\uFEFF' : '') + toCsv(grid, !!o.protect);
}
interface Captured { columns: string[]; rows: ExportValue[][]; limited: boolean }

const approx = (v: ExportValue) => (v === null ? 8 : typeof v === 'string' ? v.length * 2 + 16 : typeof v === 'object' ? v.hex.length + 16 : 16);

export interface EngineOptions {
  /** Largest size the database may grow to (PRAGMA max_page_count). */
  maxDbBytes?: number;
  /** Row counts are read for at most this many tables, and for as long as this budget lasts. */
  countMaxTables?: number;
  countBudgetMs?: number;
}

/** VACUUM INTO writes a second copy of the database into memory; SQLite has no authorizer action for VACUUM, so it is refused by its text. */
const VACUUM_INTO = /^(?:\s|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*vacuum\b[\s\S]*\binto\b/i;

/** Thrown for a SQL failure so callers can tell it from engine failures. */
class SqlFailure extends Error {}

/** One in-memory database and everything done to it. The worker owns one of these; tests build their own. */
export class SqliteEngine {
  private db: Db | null = null;
  private baseline = '';
  private captured: Captured | null = null;

  private readonly maxDbBytes: number;
  private readonly countMaxTables: number;
  private readonly countBudgetMs: number;

  constructor(private readonly s3: Sqlite3, opts: EngineOptions = {}) {
    this.maxDbBytes = opts.maxDbBytes ?? LIMITS.maxDbBytes;
    this.countMaxTables = opts.countMaxTables ?? LIMITS.countMaxTables;
    this.countBudgetMs = opts.countBudgetMs ?? LIMITS.countBudgetMs;
  }

  get isOpen(): boolean {
    return this.db !== null;
  }

  // ---- open and close

  /**
   * Opens a file image and returns its schema. The database already open stays open, with its saved state, if this one cannot be
   * read (the new one is only swapped in after its schema was read).
   */
  openBytes(bytes: Uint8Array): Schema {
    const { capi, wasm } = this.s3;
    const db = this.create();
    try {
      const p = wasm.allocFromTypedArray(bytes);
      const rc = capi.sqlite3_deserialize(db.pointer!, 'main', p, bytes.length, bytes.length, capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE);
      if (rc !== 0) throw new SqliteError(ERR.damaged, 'damaged');
      this.harden(db);
      db.selectValue('SELECT count(*) FROM sqlite_schema'); // reads page 1 and the schema; fails for damaged and encrypted files
      this.capSize(db);
    } catch (e) {
      db.close();
      if (e instanceof SqliteError) throw e;
      throw new SqliteError(ERR.damaged, 'damaged');
    }
    return this.swapIn(db);
  }

  openEmpty(): Schema {
    const db = this.create();
    try {
      this.harden(db);
      this.capSize(db);
    } catch (e) {
      db.close();
      throw e;
    }
    return this.swapIn(db);
  }

  private create(): Db {
    const db = new this.s3.oo1.DB(':memory:', 'c');
    try {
      db.exec(`PRAGMA hard_heap_limit = ${LIMITS.hardHeapBytes}`); // process wide: allocations fail with a SQL error instead of trapping
    } catch (e) {
      db.close();
      throw e;
    }
    return db;
  }

  /** Makes `db` the open database after reading its schema; on any failure the previous database, baseline and capture are put back. */
  private swapIn(db: Db): Schema {
    const prev = { db: this.db, baseline: this.baseline, captured: this.captured };
    this.db = db;
    this.captured = null;
    let schema: Schema;
    try {
      this.baseline = this.signature();
      schema = this.schema();
    } catch {
      this.db = prev.db;
      this.baseline = prev.baseline;
      this.captured = prev.captured;
      db.close();
      throw new SqliteError(ERR.damaged, 'damaged');
    }
    prev.db?.close();
    return schema;
  }

  close(): void {
    this.captured = null;
    this.db?.close();
    this.db = null;
  }

  /** The database is the user's own file, but it may be hostile: no ATTACH, no untrusted functions in views and triggers, no schema tampering. */
  private harden(db: Db): void {
    const { capi } = this.s3;
    const p = db.pointer!;
    capi.sqlite3_db_config(p, capi.SQLITE_DBCONFIG_DEFENSIVE, 1, 0);
    capi.sqlite3_db_config(p, capi.SQLITE_DBCONFIG_TRUSTED_SCHEMA, 0, 0);
    capi.sqlite3_db_config(p, capi.SQLITE_DBCONFIG_ENABLE_ATTACH_CREATE, 0, 0);
    capi.sqlite3_db_config(p, capi.SQLITE_DBCONFIG_ENABLE_ATTACH_WRITE, 0, 0);
    capi.sqlite3_limit(p, capi.SQLITE_LIMIT_ATTACHED, 0);
    capi.sqlite3_limit(p, capi.SQLITE_LIMIT_SQL_LENGTH, LIMITS.maxSql);
    capi.sqlite3_limit(p, capi.SQLITE_LIMIT_LENGTH, LIMITS.maxFile); // a value (zeroblob, printf, replace) cannot be larger than the biggest file
  }

  /** The database cannot grow beyond the cap (a runaway INSERT fails with "database or disk is full"). */
  private capSize(db: Db): void {
    const size = Number(db.selectValue('PRAGMA page_size')) || 4096;
    const now = Number(db.selectValue('PRAGMA page_count')) || 0;
    db.exec(`PRAGMA max_page_count = ${Math.max(now, Math.ceil(this.maxDbBytes / size))}`);
  }

  private get d(): Db {
    if (!this.db) throw new SqliteError(ERR.noDb, 'no_db');
    return this.db;
  }

  // ---- unsaved changes

  /** Counts of changes plus the schema and user version: any difference from the saved state means unsaved work. */
  private signature(): string {
    const d = this.d;
    return [d.changes(true), d.selectValue('PRAGMA schema_version'), d.selectValue('PRAGMA user_version')].join('/');
  }

  get dirty(): boolean {
    return this.db !== null && this.signature() !== this.baseline;
  }

  // ---- schema

  schema(): Schema {
    const d = this.d;
    const counter = { tables: 0, start: performance.now() };
    const rows = d.selectArrays(`SELECT type, name, tbl_name FROM sqlite_schema WHERE name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY type, name LIMIT ${LIMITS.maxSchemaObjects + 1}`) as [string, string, string][];
    const truncated = rows.length > LIMITS.maxSchemaObjects;
    const objects: SchemaObject[] = [];
    const indexes: IndexInfo[] = [];
    const triggers: { name: string; table: string }[] = [];
    for (const [type, name, table] of rows.slice(0, LIMITS.maxSchemaObjects)) {
      if (type === 'table' || type === 'view') objects.push(this.describe(type, name, counter));
      else if (type === 'index') indexes.push(this.describeIndexSafe(name, table));
      else if (type === 'trigger') triggers.push({ name, table });
    }
    return { objects, indexes, triggers, truncated };
  }

  private columnsOf(name: string): ColumnInfo[] {
    const rows = this.d.selectArrays('SELECT name, type, "notnull", pk, hidden FROM pragma_table_xinfo(?)', [name]) as [string, string, number, number, number][];
    return rows.filter((r) => r[4] !== 1).map((r) => ({ name: r[0], type: r[1], notNull: !!r[2], pk: r[3], generated: r[4] === 2 || r[4] === 3 }));
  }

  private tableKind(name: string): { type: string; withoutRowid: boolean } {
    const r = this.d.selectArray('SELECT type, wr FROM pragma_table_list(?) WHERE schema = \'main\'', [name]) as [string, number] | undefined;
    return { type: r?.[0] ?? 'table', withoutRowid: !!r?.[1] };
  }

  /** One object. A view whose table is gone, or that calls an unknown function, comes back with no columns and `broken` set. */
  private describe(kind: 'table' | 'view', name: string, counter: { tables: number; start: number }): SchemaObject {
    let columns: ColumnInfo[] = [];
    let broken = false;
    let info = { type: 'table', withoutRowid: false };
    try {
      columns = this.columnsOf(name);
      info = this.tableKind(name);
    } catch {
      broken = true;
      columns = [];
    }
    let rowCount: number | null = null;
    let countSkipped = false;
    if (kind === 'table' && !broken) {
      if (counter.tables >= this.countMaxTables || performance.now() - counter.start > this.countBudgetMs) {
        countSkipped = true; // do not let a file with thousands of big tables keep the page busy: counts are shown as "?"
      } else {
        counter.tables++;
        try {
          rowCount = Number(this.d.selectValue(`SELECT count(*) FROM ${quoteIdent(name)}`));
        } catch {
          rowCount = null; // for example a virtual table whose module is not built in
        }
      }
    }
    let editable = false;
    try {
      editable = kind === 'table' && !broken && info.type === 'table' && this.rowKey(name, columns, info.withoutRowid) !== null;
    } catch {
      editable = false;
    }
    return { kind, name, columns, rowCount, withoutRowid: info.withoutRowid, editable, broken, countSkipped };
  }

  private describeIndexSafe(name: string, table: string): IndexInfo {
    try {
      return this.describeIndex(name, table);
    } catch {
      return { name, table, unique: false, columns: [] };
    }
  }

  private describeIndex(name: string, table: string): IndexInfo {
    const list = this.d.selectArrays('SELECT name, "unique" FROM pragma_index_list(?)', [table]) as [string, number][];
    const unique = !!list.find((r) => r[0] === name)?.[1];
    const cols = this.d.selectArrays('SELECT name FROM pragma_index_info(?)', [name]) as [string | null][];
    return { name, table, unique, columns: cols.map((c) => c[0] ?? '(expression)') };
  }

  /** How a row of this table is found again: the rowid, or the primary key of a WITHOUT ROWID table. Null when neither is usable. */
  private rowKey(table: string, columns: ColumnInfo[], withoutRowid: boolean): RowKey | null {
    if (withoutRowid) {
      const pk = columns.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk);
      return pk.length > 0 ? { columns: pk.map((c) => c.name), rowid: false } : null;
    }
    const taken = new Set(columns.map((c) => c.name.toLowerCase()));
    const alias = ['rowid', '_rowid_', 'oid'].find((a) => !taken.has(a));
    return alias ? { columns: [alias], rowid: true, alias } : null;
  }

  private meta(table: string): { columns: ColumnInfo[]; key: RowKey | null; isTable: boolean } {
    const found = this.d.selectValue(`SELECT type FROM sqlite_schema WHERE name = ? COLLATE NOCASE AND type IN ('table','view')`, [table]);
    if (!found) throw new SqliteError(ERR.noTable, 'no_table');
    const columns = this.columnsOf(table);
    const info = this.tableKind(table);
    const isTable = found === 'table' && info.type === 'table';
    return { columns, key: isTable ? this.rowKey(table, columns, info.withoutRowid) : null, isTable };
  }

  // ---- browse

  browse(req: BrowseRequest): BrowseResult {
    if (req.filter.length > LIMITS.maxFilter) throw new SqliteError(ERR.filterTooLong, 'filter_too_long');
    const m = this.meta(req.table);
    const names = m.columns.map((c) => c.name);
    const filter = { table: req.table, columns: names, filter: req.filter };
    const count = buildCount(filter);
    let total: number;
    try {
      total = Number(this.d.selectValue(count.sql, count.params.length ? count.params : undefined));
    } catch (e) {
      if (/pattern.*too (big|long|complex)/i.test(messageOf(e))) throw new SqliteError(ERR.filterTooLong, 'filter_too_long');
      throw e;
    }
    const pages = Math.max(1, Math.ceil(total / LIMITS.pageSize));
    const page = Math.min(Math.max(0, Math.floor(req.page) || 0), pages - 1);
    const keySelect = m.key ? m.key.columns.map((c) => (m.key!.rowid ? c : quoteIdent(c))) : [];
    const q = buildBrowse({ ...filter, keySelect, tieBreak: m.key ? keySelect : [], sort: req.sort, limit: LIMITS.pageSize, offset: page * LIMITS.pageSize });
    const raw = this.d.selectArrays(q.sql, q.params) as unknown[][]; // always has limit and offset
    const kn = keySelect.length;
    return {
      columns: m.columns,
      rows: raw.map((r) => r.slice(kn).map(toCell)),
      keys: m.key ? raw.map((r) => r.slice(0, kn)) : null,
      total,
      page,
      editable: m.key !== null,
    };
  }

  // ---- run SQL

  run(sql: string): RunResult {
    const d = this.d;
    if (sql.length > LIMITS.maxSql) throw new SqliteError(ERR.sqlTooLong, 'sql_too_long');
    const before = this.signature();
    const startChanges = d.changes(true);
    const statements = splitStatements(sql);
    const t0 = performance.now();
    let grid: Captured | null = null;
    let totalRows = 0;
    let error: string | undefined;
    let failedAt: number | undefined;
    for (let i = 0; i < statements.length; i++) {
      try {
        const r = this.runOne(statements[i]);
        if (r) {
          grid = r.captured;
          totalRows = r.total;
        }
      } catch (e) {
        if (!(e instanceof SqlFailure)) throw e;
        error = e.message;
        failedAt = i + 1;
        break;
      }
    }
    const ms = performance.now() - t0;
    this.captured = grid;
    return {
      ok: error === undefined,
      error,
      failedAt,
      statements: statements.length,
      changes: d.changes(true) - startChanges,
      ms,
      grid: grid ? { columns: grid.columns, rows: grid.rows.slice(0, LIMITS.maxDisplayRows).map((r) => r.map(fromExport)) } : null,
      totalRows,
      shownLimited: grid !== null && totalRows > LIMITS.maxDisplayRows,
      exportLimited: grid?.limited ?? false,
      changed: this.signature() !== before,
    };
  }

  /** Runs one statement; returns its rows when it produces any columns. */
  private runOne(sql: string): { captured: Captured; total: number } | null {
    if (VACUUM_INTO.test(sql)) throw new SqlFailure(ERR.vacuumInto);
    let stmt;
    try {
      stmt = this.d.prepare(sql);
    } catch (e) {
      throw new SqlFailure(messageOf(e));
    }
    try {
      const n = stmt.columnCount;
      if (n === 0) {
        while (stmt.step()) { /* run to completion */ }
        return null;
      }
      const columns = Array.from({ length: n }, (_, i) => stmt.getColumnName(i));
      const rows: ExportValue[][] = [];
      let total = 0;
      let bytes = 0;
      let limited = false;
      let more = false;
      while (stmt.step()) {
        if (total >= LIMITS.maxCapture) { more = true; break; }
        total++;
        if (limited) continue;
        const row = (stmt.get([]) as unknown[]).map(toExport);
        for (const v of row) bytes += approx(v);
        rows.push(row);
        if (bytes > LIMITS.maxCaptureBytes) limited = true;
      }
      return { captured: { columns, rows, limited: limited || more }, total };
    } catch (e) {
      throw new SqlFailure(messageOf(e));
    } finally {
      stmt.finalize();
    }
  }

  // ---- edit

  private checkKey(key: RowKey, values: readonly unknown[]): void {
    if (values.length !== key.columns.length) throw new SqliteError(ERR.notEditable, 'bad_key');
  }

  updateCell(table: string, column: string, key: unknown[], value: string | number | bigint | null): number {
    const m = this.meta(table);
    const col = m.columns.find((c) => c.name === column);
    if (!m.key || !col || col.generated) throw new SqliteError(ERR.notEditable, 'not_editable');
    this.checkKey(m.key, key);
    return this.write(buildUpdate(table, column, m.key), [value, ...key]);
  }

  deleteRow(table: string, key: unknown[]): number {
    const m = this.meta(table);
    if (!m.key) throw new SqliteError(ERR.notEditable, 'not_editable');
    this.checkKey(m.key, key);
    return this.write(buildDelete(table, m.key), key);
  }

  /** Inserts one row with the given text values; columns not listed use their defaults. */
  insertRow(table: string, values: Record<string, string | null>): number {
    const m = this.meta(table);
    if (!m.isTable) throw new SqliteError(ERR.notEditable, 'not_editable');
    const cols = m.columns.filter((c) => !c.generated && Object.prototype.hasOwnProperty.call(values, c.name));
    return this.write(buildInsert(table, cols.map((c) => c.name)), cols.map((c) => values[c.name]));
  }

  private write(sql: string, bind: unknown[]): number {
    const d = this.d;
    const before = d.changes(true);
    try {
      d.exec({ sql, bind: bind as never });
    } catch (e) {
      throw new SqliteError(messageOf(e), 'sql_error');
    }
    return d.changes(true) - before;
  }

  // ---- export

  /** The whole database as a file. Refused inside an open transaction, where the memory image is not a consistent state. */
  exportDb(): Uint8Array {
    const d = this.d;
    if (this.s3.capi.sqlite3_get_autocommit(d.pointer!) === 0) throw new SqliteError(ERR.openTx, 'open_transaction');
    const bytes = this.s3.capi.sqlite3_js_db_export(d.pointer!);
    this.baseline = this.signature();
    return bytes;
  }

  exportResult(format: ExportFormat, csv: CsvOptions = {}): { text: string; rows: number } | null {
    if (!this.captured) return null;
    return { text: format === 'csv' ? csvText(this.captured, csv) : toJson(this.captured), rows: this.captured.rows.length };
  }

  /** A whole table (all rows, in rowid order) as CSV or JSON, up to the row limit. */
  exportTable(table: string, format: ExportFormat, csv: CsvOptions = {}): { text: string; rows: number; limited: boolean } {
    const m = this.meta(table);
    const names = m.columns.map((c) => c.name);
    const stmt = this.d.prepare(`SELECT ${names.map(quoteIdent).join(', ')} FROM ${quoteIdent(table)} LIMIT ${LIMITS.maxExportRows + 1}`);
    const rows: ExportValue[][] = [];
    try {
      while (stmt.step()) rows.push((stmt.get([]) as unknown[]).map(toExport));
    } catch (e) {
      throw new SqliteError(messageOf(e), 'sql_error');
    } finally {
      stmt.finalize();
    }
    const limited = rows.length > LIMITS.maxExportRows;
    if (limited) rows.length = LIMITS.maxExportRows;
    const grid = { columns: names, rows };
    return { text: format === 'csv' ? csvText(grid, csv) : toJson(grid), rows: rows.length, limited };
  }

  // ---- import

  importCsv(name: string, text: string, header: boolean): { rows: number; columns: number } {
    const d = this.d;
    const table = name.trim();
    if (!table || table.toLowerCase().startsWith('sqlite_')) throw new SqliteError(ERR.badName, 'bad_name');
    if (d.selectValue('SELECT 1 FROM sqlite_schema WHERE name = ? COLLATE NOCASE', [table])) throw new SqliteError(ERR.tableExists, 'table_exists');
    const csv = prepareCsv(text, header);
    const cols = csv.names.map((n, i) => ({ name: n, type: csv.types[i] }));
    d.exec('SAVEPOINT morph_import');
    try {
      d.exec(buildCreateTable(table, cols));
      const stmt = d.prepare(buildInsert(table, csv.names));
      try {
        for (const r of csv.rows) {
          stmt.bind(r.map((v, i) => (cols[i].type === 'TEXT' ? v : v.trim() === '' ? null : Number(v.trim()))) as never);
          stmt.step();
          stmt.reset(true);
        }
      } finally {
        stmt.finalize();
      }
      d.exec('RELEASE morph_import');
    } catch (e) {
      try { d.exec('ROLLBACK TO morph_import; RELEASE morph_import'); } catch { /* the transaction is gone already */ }
      throw new SqliteError(messageOf(e), 'sql_error');
    }
    return { rows: csv.rows.length, columns: cols.length };
  }
}

function fromExport(v: ExportValue): Cell {
  if (typeof v === 'bigint') return toCell(v);
  if (v !== null && typeof v === 'object') return { t: 'blob', size: v.hex.length / 2, hex: v.hex.slice(0, LIMITS.blobPreviewBytes * 2) };
  return toCell(v);
}

function messageOf(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.replace(/^SQLITE_\w+:\s*/, '').replace(/^sqlite3 result code \d+:\s*/, '') || 'SQL error';
}
