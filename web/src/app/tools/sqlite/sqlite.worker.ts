/// <reference lib="webworker" />
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { serveTool } from '../../core/tool-runner/worker-host';
import { SQLITE_WASM_URL } from './sqlite-assets';
import { Sqlite3, SqliteEngine } from './sqlite-engine';
import { runSqliteJob, SqliteJob, SqliteResult } from './sqlite-job';

/** The package types the start function without options, but it passes them on to the Emscripten module. */
const init = sqlite3InitModule as unknown as (options: object) => Promise<Sqlite3>;

// Databases stay in memory. On a cross-origin isolated page the library would otherwise start workers for storage that Morph does not use or serve.
(globalThis as unknown as { sqlite3ApiConfig?: object }).sqlite3ApiConfig = { disable: { vfs: { opfs: true, 'opfs-vfs': true, 'opfs-wl': true, 'opfs-sahpool': true, kvvfs: true } } };

let engine: Promise<SqliteEngine> | undefined;
const getEngine = () =>
  (engine ??= init({
    locateFile: (path: string) => (path.endsWith('.wasm') ? new URL(SQLITE_WASM_URL, self.location.origin).href : path),
    print: () => undefined,
    printErr: () => undefined,
  }).then((s3) => new SqliteEngine(s3), (e) => { engine = undefined; throw e; }));

serveTool<SqliteJob, SqliteResult>(async (job) => runSqliteJob(job, await getEngine()));
