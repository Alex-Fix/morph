/// <reference lib="webworker" />
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { serveTool } from '../../core/tool-runner/worker-host';
import { SQLITE_WASM_URL } from './sqlite-assets';
import { Sqlite3, SqliteEngine } from './sqlite-engine';
import { runSqliteJob, SqliteJob, SqliteResult } from './sqlite-job';

/** The package types the start function without options, but it passes them on to the Emscripten module. */
const init = sqlite3InitModule as unknown as (options: object) => Promise<Sqlite3>;

let engine: Promise<SqliteEngine> | undefined;
const getEngine = () =>
  (engine ??= init({
    locateFile: (path: string) => (path.endsWith('.wasm') ? new URL(SQLITE_WASM_URL, self.location.origin).href : path),
    print: () => undefined,
    printErr: () => undefined,
  }).then((s3) => new SqliteEngine(s3), (e) => { engine = undefined; throw e; }));

serveTool<SqliteJob, SqliteResult>(async (job) => runSqliteJob(job, await getEngine()));
