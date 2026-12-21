/** Limits and shared types for the SQLite tool. No Angular, no DOM. */

export const LIMITS = {
  /** Largest database file the page opens. The file is copied into the wasm heap, so the tab needs about twice this. */
  maxFile: 256 * 1024 * 1024,
  /** Rows drawn for one result. The worker keeps up to `maxCapture` rows for export. */
  maxDisplayRows: 5000,
  maxCapture: 100_000,
  pageSize: 100,
  /** A text cell longer than this is cut when it leaves the worker (the export still has all of it). */
  maxCellChars: 10_000,
  /** Characters shown before "Show more". */
  previewChars: 200,
  /** Bytes of a BLOB shown as hex. */
  blobPreviewBytes: 32,
  maxSql: 1_000_000,
  maxCsvBytes: 50 * 1024 * 1024,
  maxCsvRows: 1_000_000,
  maxColumns: 2000,
  maxSchemaObjects: 1000,
  maxExportRows: 1_000_000,
  /** Rough memory kept for export of one result. */
  maxCaptureBytes: 64 * 1024 * 1024,
  /** The database may grow to this size (PRAGMA max_page_count); the file opened is at most `maxFile`. */
  maxDbBytes: 512 * 1024 * 1024,
  /** SQLite's heap (the database lives in it) may not pass this: a bigger request fails with a SQL error instead of trapping. */
  hardHeapBytes: 1536 * 1024 * 1024,
  maxFilter: 200,
  /** Row counts in the schema: at most this many tables, and for this long. The rest show "?". */
  countMaxTables: 200,
  countBudgetMs: 1500,
} as const;

/** One value as it crosses from the worker to the page. Plain strings and numbers are shown as they are. */
export type Cell =
  | null
  | number
  | string
  | { t: 'big'; v: string }
  | { t: 'blob'; size: number; hex: string }
  | { t: 'long'; head: string; length: number };

export interface ColumnInfo {
  name: string;
  type: string;
  notNull: boolean;
  pk: number;
  /** A generated column: it can be read but not written. */
  generated: boolean;
}

export interface IndexInfo { name: string; table: string; unique: boolean; columns: string[] }
export interface SchemaObject {
  kind: 'table' | 'view';
  name: string;
  columns: ColumnInfo[];
  /** Null for views and for tables whose count failed. */
  rowCount: number | null;
  withoutRowid: boolean;
  /** Its columns could not be read (a view of a missing table, an unknown function). It is listed with no columns. */
  broken: boolean;
  /** The row count was left out (too many tables or too slow), shown as "?". */
  countSkipped: boolean;
  /** Rows of this table can be changed through the page (a rowid or a primary key, and not a view or virtual table). */
  editable: boolean;
}
export interface Schema {
  objects: SchemaObject[];
  indexes: IndexInfo[];
  triggers: { name: string; table: string }[];
  /** More objects exist than were read. */
  truncated: boolean;
}

export interface Grid {
  columns: string[];
  rows: Cell[][];
}

export class SqliteError extends Error {
  constructor(message: string, readonly kind: string = 'sqlite_error') {
    super(message);
    this.name = 'SqliteError';
  }
}

export const ERR = {
  notDb: 'This file is not a SQLite database (it does not start with "SQLite format 3").',
  tooBig: 'This database is larger than 256 MB, which is the most this page opens.',
  empty: 'This file is empty. Use "Create an empty database" to start a new one.',
  damaged: 'This database could not be read. It may be damaged, encrypted or cut short.',
  noDb: 'No database is open.',
  noTable: 'That table does not exist any more.',
  notEditable: 'This table cannot be edited here because it has no rowid or primary key.',
  crash: 'The database engine stopped. Open the file again.',
  csvBinary: 'That file does not look like text. Choose a UTF-8 CSV file instead.',
  csvTooBig: 'This CSV file is larger than 50 MB.',
  csvEmpty: 'The CSV file has no rows.',
  csvRows: 'This CSV has more than 1,000,000 rows.',
  csvColumns: 'This CSV has more than 2000 columns.',
  tableExists: 'A table with that name already exists.',
  badName: 'Enter a name for the new table.',
  openTx: 'A transaction is still open. Run COMMIT or ROLLBACK first, then save the database.',
  noResult: 'There is no result to export. Run a query that returns rows first.',
  filterTooLong: 'The filter text is too long (at most 200 characters).',
  vacuumInto: 'VACUUM INTO is not available here. Use "Download database" to save a copy.',
  sqlTooLong: 'This SQL text is longer than 1,000,000 characters.',
} as const;
