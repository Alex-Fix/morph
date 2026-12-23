# SQLite tool

Date: 2026-12-21 · Status: implemented (issue #181)

## What it does

`/sqlite` (group Inspect) opens a `.db`, `.sqlite`, `.sqlite3` or `.db3` file, or starts an empty database, and lets the visitor:

- see the schema: tables and views with their columns (type, primary key, not null) and row counts, indexes, triggers;
- browse a table or view: 100 rows per page, sort by a column (click the heading: ascending, descending, none), filter by text (case-insensitive "contains" over every column, wildcards are literal, at most 200 characters); a sorted page ends with the row key (rowid or primary key) as a tie-breaker so pages never repeat or skip rows;
- run SQL in the shared code editor (`core/code-editor/`, SQLite highlighting; Tab indents, Esc then Tab leaves; see `2026-12-22-code-editor.md`) (Ctrl/Cmd+Enter): several statements run one after another; the last result is shown as a table with the rows affected and the time; a failed statement shows SQLite's message and its number, and the statements before it stay applied;
- edit a cell (nothing is written when the text is unchanged; an untouched box over NULL stays NULL; a cell that held a number and whose new text reads back as exactly that number is bound as a number, so the storage class is kept), add a row (a field left blank uses the column default, "Empty text" stores an empty string), delete a row, for tables that have a rowid or (WITHOUT ROWID) a primary key; views, virtual tables and BLOB or very long cells are read-only;
- export a table (all rows) or the current result as CSV or JSON, and the whole database as a `.db` download;
- import a CSV into a new table (separator detected, optional header row, INTEGER/REAL/TEXT inferred per column; a whole number of more than 15 digits, or any plain digit string a double cannot hold exactly, stays TEXT instead of being rounded; blank cells in numeric columns are NULL; a row with more cells than the header loses the extra cells, which the page says);
- see "Unsaved changes" whenever the open database differs from its last saved state, with a confirmation before it is replaced, closed or left (route guard and `beforeunload`).

## Engine

`@sqlite.org/sqlite-wasm` 3.55.0-build1 (SQLite 3.55). Licences: the package wrapper and typings are Apache-2.0 (checked in its `package.json` and `LICENSE.md`), the bundled SQLite code is public domain, the Emscripten glue is MIT / University of Illinois-NCSA. `dist/sqlite3.wasm` is 909 KB; the JavaScript is bundled into the lazy worker chunk (237 kB, 65 kB gzipped). Nothing loads until the tool opens.

Self-hosting follows the jq pattern: `angular.json` copies `sqlite3.wasm` to `/sqlite/3.55.0-build1/`; the worker calls the module start function with `locateFile` pointing there, so the `new URL('sqlite3.wasm', import.meta.url)` fallback in the package is never used. The service worker caches it in a lazy `sqlite-wasm` group; `scripts/offline.mjs` lists it in `offline.json` and fails the build when the group is missing, lazy or prefetched; `scripts/check-ffmpeg-version.mjs` fails when `SQLITE_VERSION` or the `angular.json` folder drifts from the installed package; nginx serves `/sqlite/` immutable as `application/wasm`. The CSP is unchanged: `'wasm-unsafe-eval'` was already in `script-src` (ffmpeg), `worker-src 'self' blob:` covers the worker, and `'unsafe-eval'` is never used. The Origin Private File System and IndexedDB are not used: the database lives in memory in the worker and nothing is stored.

## Files (`src/app/tools/sqlite/`)

Pure (no Angular, no DOM): `sql-split.ts` (statement splitter: quotes, comments, trigger bodies), `sql-build.ts` (identifier quoting, browse, count, update, delete, insert builders), `sqlite-pager.ts`, `sqlite-file.ts` (16-byte header, page size and size checks), `sqlite-values.ts` (cells, hex preview, truncation), `sqlite-export.ts` (CSV and JSON), `sqlite-csv.ts` (parser, delimiter, names, types), `sqlite-model.ts` (limits, types, messages). Engine and protocol: `sqlite-engine.ts` (all work on one database, given the loaded module so tests can supply the Node build), `sqlite-job.ts` (job and result types, error mapping), `sqlite.worker.ts`, `sqlite-runner.ts`, `sqlite-assets.ts`. UI: `sqlite-page.*`, `sqlite-grid.*`. The CSV parsing helpers were written for this tool rather than imported from the CSV tool (tools never import from each other).

## Threat model and limits

The SQL, the database and the CSV are the visitor's own data, but the file may come from anywhere, so it is untrusted.

| Limit | Value |
| --- | --- |
| Database file | 256 MB (checked on the Blob size before reading; the file is copied into the wasm heap, so the tab needs about twice that) |
| Rows drawn per result | 5000 (a notice says so); the worker keeps up to 100,000 rows (about 64 MB) of the last result for export, and says when the export is shorter |
| Table export | 1,000,000 rows |
| Text in a cell | 10,000 characters leave the worker; the page shows 200 and a "Show more" button; the export has all of it |
| BLOB | hex preview of 32 bytes with the size; blobs are not editable |
| CSV import | 50 MB, 1,000,000 rows, 2000 columns |
| SQL text | 1,000,000 characters |
| Schema | the first 1000 objects; row counts for at most 200 tables and 1.5 s, the rest show "?" |
| Filter text | 200 characters (longer gives a clear message) |
| Database growth | 512 MB (`PRAGMA max_page_count`): a runaway INSERT fails with "database or disk is full" |
| One value | 256 MB (`SQLITE_LIMIT_LENGTH`): `zeroblob(2000000000)` and similar give "string or blob too big" |
| SQLite heap | 1.5 GB (`PRAGMA hard_heap_limit`, process wide): bigger requests fail as SQL errors instead of trapping the tab |

- **Hostile files.** Only the first 100 bytes are read to check the `SQLite format 3\0` header and the page size before the rest is loaded. The database is opened with `sqlite3_deserialize` in a new connection and only replaces the open one when it reads (`SELECT count(*) FROM sqlite_schema`) and its schema was read; on any failure the previous database, its saved state and its unsaved flag are put back; damaged, encrypted or cut files give "could not be read", never a crash of the tab. A view whose table is missing or that calls an unknown function does not fail the open: the schema is read per object, and such an object is listed as "Cannot be read" with no columns. After opening: `SQLITE_DBCONFIG_DEFENSIVE` (no `writable_schema`, no shadow-table writes), `TRUSTED_SCHEMA` off (views and triggers of the file cannot call unsafe functions), `ENABLE_ATTACH_CREATE`/`WRITE` off and `SQLITE_LIMIT_ATTACHED` 0 (no ATTACH). `VACUUM INTO` is refused by the page by its text (SQLite's authorizer has no action code for VACUUM, so it cannot be denied there); a text match is a guard against accidents, not a security boundary, but the copy would live in the same bounded heap. No authorizer is installed otherwise: the visitor may write to their own in-memory copy. `load_extension` does not exist in the wasm build. A WebAssembly trap is reported as "The database engine stopped" and the page restarts the worker.
- **Statements.** Everything the page builds itself quotes identifiers (`"` doubled) and binds every value; the filter, edits, inserts and CSV rows are parameters, never text. The user's own SQL is run as typed, on the in-memory copy only.
- **Output.** Every value is shown by interpolation (never as HTML); column names too. Blobs and long text are shortened as above. CSV export has two checkboxes, both off by default: "Protect against spreadsheet formulas" (text that starts with `=`, `+`, `-` or `@` gets a leading apostrophe) and "Add a byte order mark (BOM) for Excel". JSON: a REAL of +Infinity or -Infinity (for example `1e999`) is written as `null`, because JSON has no infinity (`JSON.stringify` behaviour); NaN cannot occur in SQLite (it is NULL).
- **Long queries.** There is no in-engine timeout. "Stop" first asks for confirmation when the database has unsaved changes (they are lost; a download is not possible while the worker is busy, so "Download first" is not offered), then aborts the job, which terminates the worker (the database is gone with it); the page opens the last saved copy again (the opened file, or the last "Download database") and says that changes since then are lost. A new empty database is recreated empty. "Working" and Stop appear only after 250 ms (and are scrolled into view). Opening the saved copy again gets the same delay, so the second click of a double click does nothing; while it runs the page says so, and stopping that step too closes the database and says that. The rows of the open table are read again unless reading them was the stopped job (an endless view would only hang again). A crash of the engine takes the same path. Leaving the page only terminates the worker; nothing is opened again.
- **Result of Run (#228).** After the Run button the result scrolls into view and takes the focus (`shared/result-view.ts`), unless the person did something else meanwhile. After Ctrl+Enter the focus stays in the editor, the page does not scroll to the result, and a screen reader hears the result line. An error of any action, also of a query run with Ctrl+Enter, scrolls into view. After a CSV import the focus moves to the rows of the new table, because the import form is gone.
- **Saving.** The download is `sqlite3_js_db_export` of the connection. It is refused inside an open transaction. After a download the unsaved flag clears and that copy becomes the one used after a stop. Known limitation: the browser gives the page no signal that the download finished or was kept, so the baseline is set when the file is handed to the browser; if the visitor cancels the save dialog, the page still believes it is saved.

## Privacy

File names, table names, SQL text and content never leave the device. Usage events (`StatsService`) carry tool `sqlite`, converter (`open`, `new`, `query`, `edit`, `export-db`, `export-csv`, `export-json`, `import-csv`), the extension (`db`, `sqlite`, ... or `csv`), size and status; errors carry only the kind (`sql_error`, `not_sqlite`, ...), never SQLite's message (which can contain names from the database). Browsing and refreshing the schema are not recorded.

## Verified and not verified

Unit tests cover the splitter, builders, pager, header validation, values, exports and CSV helpers, and `sqlite-engine.spec.ts` runs the real SQLite wasm (the Node build of the same package) through the engine and the job protocol: schema, browse, sort, filter, paging, run, errors, edits, WITHOUT ROWID, dirty tracking, export and re-open, transactions, damaged files, no ATTACH, CSV import. Also covered: broken views, rollback when a swap fails, the count budget, size and value limits, VACUUM INTO, tie-breaking, CSV options, storage classes of edits, long CSV integers. `npm run build` emits exactly one `sqlite3.wasm` (`dist/web/browser/sqlite/3.55.0-build1/`, 909 KB), which is the only one in `offline.json` and `ngsw.json`; the `import.meta.url` fallback copy is not emitted. `sqlite-page.spec.ts` runs the page with a fake runner: Stop (also with unsaved changes, after a download, twice in a row and while the copy is opened again), crash recovery, leaving during a job, focus and error placement. In real desktop Chrome, against the development server, a UI review ran Stop successfully, and a later check covered the worker with the browser build of SQLite, cell widths, a double click on Stop, leaving during an endless query (the worker ends) and focus after adding a row, at 1280, 390 and 320 px (the two narrow ones with touch emulation). Not checked: other browsers, real phones, and stopping while a large saved copy is being opened again (only with the fake runner).

## Not done

Persistence (OPFS, IndexedDB), editing BLOB or very long cells, composite foreign-key helpers, query plans, progress-handler timeouts (the wasm API does not expose them), multiple databases, SQLCipher.
