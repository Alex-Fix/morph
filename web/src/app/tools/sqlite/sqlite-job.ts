import { BrowseRequest, BrowseResult, CsvOptions, RunResult, SqliteEngine } from './sqlite-engine';
import { validateDbFile } from './sqlite-file';
import { ERR, LIMITS, Schema, SqliteError } from './sqlite-model';

/** Work for the worker. A file goes over as a Blob and is read inside the worker. Nothing here is sent to a server. */
export type SqliteJob =
  | { op: 'open'; file: Blob }
  | { op: 'new' }
  | { op: 'close' }
  | { op: 'schema' }
  | { op: 'browse'; req: BrowseRequest }
  | { op: 'run'; sql: string }
  | { op: 'update'; table: string; column: string; key: unknown[]; value: string | number | bigint | null }
  | { op: 'insert'; table: string; values: Record<string, string | null> }
  | { op: 'delete'; table: string; key: unknown[] }
  | { op: 'exportDb' }
  | { op: 'exportResult'; format: 'csv' | 'json'; csv?: CsvOptions }
  | { op: 'exportTable'; table: string; format: 'csv' | 'json'; csv?: CsvOptions }
  | { op: 'import'; name: string; text: string; header: boolean };

/** Every answer says whether the database now differs from its last saved state. */
export type SqliteResult = { dirty: boolean } & (
  | { op: 'opened'; schema: Schema; size: number }
  | { op: 'closed' }
  | { op: 'schema'; schema: Schema }
  | { op: 'browse'; browse: BrowseResult }
  | { op: 'run'; run: RunResult }
  | { op: 'changed'; changes: number }
  | { op: 'file'; blob: Blob; rows: number; limited: boolean }
  | { op: 'imported'; rows: number; columns: number }
);

const CSV_TYPE = 'text/csv;charset=utf-8';

/** Reads the whole file, after checking its first bytes and its size, so a wrong or huge file is refused without being loaded. */
async function readDb(file: Blob): Promise<Uint8Array> {
  const head = new Uint8Array(await file.slice(0, 100).arrayBuffer());
  validateDbFile(head, file.size);
  return new Uint8Array(await file.arrayBuffer());
}

/** Engine failures become messages for the screen. A WebAssembly trap means the engine is unusable ('engine_crash': the page restarts the worker). */
export async function runSqliteJob(job: SqliteJob, engine: SqliteEngine): Promise<SqliteResult> {
  try {
    return await run(job, engine);
  } catch (e) {
    if (e instanceof SqliteError) throw e;
    const name = e instanceof Error ? e.name : '';
    if (name === 'SQLite3Error') throw new SqliteError((e as Error).message.replace(/^SQLITE_\w+:\s*/, ''), 'sql_error');
    if (name === 'RuntimeError' || /out of memory|memory access|unreachable|abort/i.test(String((e as Error)?.message))) throw new SqliteError(ERR.crash, 'engine_crash');
    throw e;
  }
}

async function run(job: SqliteJob, engine: SqliteEngine): Promise<SqliteResult> {
  const dirty = () => engine.isOpen && engine.dirty;
  switch (job.op) {
    case 'open': {
      const bytes = await readDb(job.file);
      return { op: 'opened', schema: engine.openBytes(bytes), size: bytes.length, dirty: false };
    }
    case 'new':
      return { op: 'opened', schema: engine.openEmpty(), size: 0, dirty: false };
    case 'close':
      engine.close();
      return { op: 'closed', dirty: false };
    case 'schema':
      return { op: 'schema', schema: engine.schema(), dirty: dirty() };
    case 'browse':
      return { op: 'browse', browse: engine.browse(job.req), dirty: dirty() };
    case 'run': {
      const run = engine.run(job.sql);
      return { op: 'run', run, dirty: dirty() };
    }
    case 'update': {
      const changes = engine.updateCell(job.table, job.column, job.key, job.value);
      return { op: 'changed', changes, dirty: dirty() };
    }
    case 'insert':
      return { op: 'changed', changes: engine.insertRow(job.table, job.values), dirty: dirty() };
    case 'delete':
      return { op: 'changed', changes: engine.deleteRow(job.table, job.key), dirty: dirty() };
    case 'exportDb': {
      const bytes = engine.exportDb();
      return { op: 'file', blob: new Blob([bytes as BlobPart], { type: 'application/vnd.sqlite3' }), rows: 0, limited: false, dirty: false };
    }
    case 'exportResult': {
      const r = engine.exportResult(job.format, job.csv);
      if (!r) throw new SqliteError(ERR.noResult, 'no_result');
      return { op: 'file', blob: new Blob([r.text], { type: job.format === 'csv' ? CSV_TYPE : 'application/json' }), rows: r.rows, limited: false, dirty: dirty() };
    }
    case 'exportTable': {
      const r = engine.exportTable(job.table, job.format, job.csv);
      return { op: 'file', blob: new Blob([r.text], { type: job.format === 'csv' ? CSV_TYPE : 'application/json' }), rows: r.rows, limited: r.limited, dirty: dirty() };
    }
    case 'import': {
      if (!engine.isOpen) throw new SqliteError(ERR.noDb, 'no_db');
      if (job.text.length > LIMITS.maxCsvBytes) throw new SqliteError(ERR.csvTooBig, 'csv_too_big');
      const r = engine.importCsv(job.name, job.text, job.header);
      return { op: 'imported', rows: r.rows, columns: r.columns, dirty: dirty() };
    }
  }
}
