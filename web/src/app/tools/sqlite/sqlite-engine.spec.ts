import { beforeAll, describe, expect, it, vi } from 'vitest';
import { SqliteEngine, Sqlite3 } from './sqlite-engine';
import { runSqliteJob } from './sqlite-job';
import { LIMITS } from './sqlite-model';

// The engine tests run the real SQLite WebAssembly build for Node (the same SQLite as the browser build). Tests run from web/.
let s3: Sqlite3 | null = null;
let skipReason = '';

beforeAll(async () => {
  try {
    const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    const url = `file://${cwd}/node_modules/@sqlite.org/sqlite-wasm/dist/node.mjs`;
    const mod = (await import(/* @vite-ignore */ url)) as { default: (o?: object) => Promise<Sqlite3> };
    s3 = await mod.default({ print: () => undefined, printErr: () => undefined });
  } catch (e) {
    skipReason = String(e);
  }
});

const engine = () => {
  if (!s3) throw new Error(`SQLite wasm not available here: ${skipReason}`);
  return new SqliteEngine(s3);
};

function sample(): SqliteEngine {
  const e = engine();
  e.openEmpty();
  e.run(`CREATE TABLE people (id INTEGER PRIMARY KEY, name TEXT NOT NULL, age INTEGER, photo BLOB);
         INSERT INTO people (name, age, photo) VALUES ('Ann', 31, x'00ff10'), ('Bob', 25, NULL), ('Cy;d', 40, NULL);
         CREATE INDEX people_name ON people(name);
         CREATE VIEW adults AS SELECT name FROM people WHERE age > 30;
         CREATE TABLE kv (k TEXT, v TEXT, PRIMARY KEY (k, v)) WITHOUT ROWID;
         INSERT INTO kv VALUES ('a', '1'), ('b', '2');`);
  return e;
}

describe('SqliteEngine (real wasm)', () => {
  it('reads the schema: tables, views, indexes, columns and counts', () => {
    const e = sample();
    const s = e.schema();
    const people = s.objects.find((o) => o.name === 'people')!;
    expect(people.rowCount).toBe(3);
    expect(people.editable).toBe(true);
    expect(people.columns.map((c) => [c.name, c.type, c.pk, c.notNull])).toEqual([['id', 'INTEGER', 1, false], ['name', 'TEXT', 0, true], ['age', 'INTEGER', 0, false], ['photo', 'BLOB', 0, false]]);
    expect(s.objects.find((o) => o.name === 'adults')).toMatchObject({ kind: 'view', rowCount: null, editable: false });
    expect(s.objects.find((o) => o.name === 'kv')).toMatchObject({ withoutRowid: true, editable: true });
    expect(s.indexes).toContainEqual({ name: 'people_name', table: 'people', unique: false, columns: ['name'] });
  });

  it('browses with sort, filter and page size, showing blobs as hex', () => {
    const e = sample();
    const all = e.browse({ table: 'people', page: 0, filter: '', sort: null });
    expect(all.total).toBe(3);
    expect(all.rows[0][3]).toEqual({ t: 'blob', size: 3, hex: '00ff10' });
    expect(all.keys).toEqual([[1], [2], [3]]);
    const sorted = e.browse({ table: 'people', page: 0, filter: '', sort: { column: 'age', dir: 'desc' } });
    expect(sorted.rows.map((r) => r[1])).toEqual(['Cy;d', 'Ann', 'Bob']);
    const filtered = e.browse({ table: 'people', page: 5, filter: ';', sort: null });
    expect(filtered.total).toBe(1);
    expect(filtered.page).toBe(0);
    expect(e.browse({ table: 'people', page: 0, filter: "x' OR 1=1 --", sort: null }).total).toBe(0);
    expect(e.browse({ table: 'people', page: 0, filter: '%', sort: null }).total).toBe(0); // wildcards are literal
  });

  it('pages 100 rows at a time', () => {
    const e = engine();
    e.openEmpty();
    e.run('CREATE TABLE n (i INTEGER); WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 250) INSERT INTO n SELECT i FROM c;');
    const p2 = e.browse({ table: 'n', page: 2, filter: '', sort: null });
    expect(p2.rows).toHaveLength(50);
    expect(p2.rows[0]).toEqual([201]);
    expect(e.browse({ table: 'n', page: 99, filter: '', sort: null }).page).toBe(2);
  });

  it('runs SQL: rows, rows affected, timing, and errors with the statement number', () => {
    const e = sample();
    const sel = e.run('SELECT id, name FROM people ORDER BY id; SELECT count(*) AS n FROM people');
    expect(sel).toMatchObject({ ok: true, statements: 2, changes: 0, totalRows: 1 });
    expect(sel.grid).toEqual({ columns: ['n'], rows: [[3]] });
    expect(sel.ms).toBeGreaterThanOrEqual(0);
    const upd = e.run("UPDATE people SET age = age + 1 WHERE name <> 'Bob'");
    expect(upd).toMatchObject({ ok: true, changes: 2, grid: null, changed: true });
    const bad = e.run('SELECT 1; SELECT * FROM nope; SELECT 3');
    expect(bad).toMatchObject({ ok: false, failedAt: 2, statements: 3 });
    expect(bad.error).toMatch(/no such table: nope/);
    expect(e.run('SELEKT 1').error).toMatch(/syntax error/);
  });

  it('caps the rows it shows and says so', () => {
    const e = engine();
    e.openEmpty();
    const r = e.run('WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 6000) SELECT i FROM c');
    expect(r.grid!.rows).toHaveLength(LIMITS.maxDisplayRows);
    expect(r.shownLimited).toBe(true);
    expect(r.totalRows).toBe(6000);
    expect(e.exportResult('csv')!.rows).toBe(6000);
  });

  it('keeps big integers, long text and blobs intact', () => {
    const e = engine();
    e.openEmpty();
    const r = e.run(`SELECT 9223372036854775807 AS big, zeroblob(100) AS b, printf('%.*c', 20000, 'x') AS t`);
    const row = r.grid!.rows[0];
    expect(row[0]).toEqual({ t: 'big', v: '9223372036854775807' });
    expect(row[1]).toMatchObject({ t: 'blob', size: 100 });
    expect(row[2]).toMatchObject({ t: 'long', length: 20000 });
    const csv = e.exportResult('csv')!.text;
    expect(csv).toContain('9223372036854775807');
    expect(csv.length).toBeGreaterThan(20000);
  });

  it('edits cells, inserts and deletes with parameters only', () => {
    const e = sample();
    const evil = "x'); DROP TABLE people; --";
    expect(e.updateCell('people', 'name', [2], evil)).toBe(1);
    expect(e.browse({ table: 'people', page: 0, filter: '', sort: null }).rows[1][1]).toBe(evil);
    expect(e.updateCell('people', 'age', [2], null)).toBe(1);
    expect(e.updateCell('people', 'age', [2], '33')).toBe(1);
    expect(e.run('SELECT typeof(age) FROM people WHERE id = 2').grid!.rows[0][0]).toBe('integer');
    expect(e.insertRow('people', { name: 'Dee', age: '5' })).toBe(1);
    expect(e.run('SELECT name, age FROM people WHERE id = 4').grid!.rows[0]).toEqual(['Dee', 5]);
    expect(e.insertRow('people', { name: 'Eve' })).toBe(1); // age and photo use their defaults (NULL)
    expect(() => e.insertRow('people', {})).toThrowError(/NOT NULL/); // name has no default
    expect(e.deleteRow('people', [1])).toBe(1);
    expect(e.deleteRow('people', [1])).toBe(0);
    expect(e.run('SELECT count(*) FROM people').grid!.rows[0][0]).toBe(4);
    expect(() => e.updateCell('people', 'nope', [2], 'x')).toThrowError(/cannot be edited/);
    expect(() => e.updateCell('adults', 'name', [1], 'x')).toThrowError(/cannot be edited/);
    expect(() => e.deleteRow('missing', [1])).toThrowError(/does not exist/);
  });

  it('edits WITHOUT ROWID tables by primary key, and refuses tables with no usable key', () => {
    const e = sample();
    const kv = e.browse({ table: 'kv', page: 0, filter: '', sort: null });
    expect(kv.keys).toEqual([['a', '1'], ['b', '2']]);
    expect(e.updateCell('kv', 'v', ['b', '2'], 'two')).toBe(1);
    e.run('CREATE TABLE odd (rowid TEXT, _rowid_ TEXT, oid TEXT); INSERT INTO odd VALUES (1, 2, 3)');
    const odd = e.browse({ table: 'odd', page: 0, filter: '', sort: null });
    expect(odd.editable).toBe(false);
    expect(odd.keys).toBeNull();
    expect(() => e.deleteRow('odd', [1])).toThrowError(/cannot be edited/);
  });

  it('tracks unsaved changes and exports a database that opens again', () => {
    const e = sample();
    const bytes = e.exportDb();
    expect(e.dirty).toBe(false);
    expect(new TextDecoder().decode(bytes.slice(0, 15))).toBe('SQLite format 3');
    e.run("INSERT INTO people (name) VALUES ('Zed')");
    expect(e.dirty).toBe(true);
    const saved = e.exportDb();
    expect(e.dirty).toBe(false);
    e.run('CREATE TABLE t2 (a)');
    expect(e.dirty).toBe(true);
    e.run('DROP TABLE t2');
    e.run('PRAGMA user_version = 7');
    expect(e.dirty).toBe(true);
    const again = engine();
    again.openBytes(saved);
    expect(again.dirty).toBe(false);
    expect(again.run('SELECT count(*) FROM people').grid!.rows[0][0]).toBe(4);
  });

  it('refuses to save in the middle of a transaction', () => {
    const e = sample();
    e.run('BEGIN; DELETE FROM kv');
    expect(() => e.exportDb()).toThrowError(/transaction is still open/);
    e.run('ROLLBACK');
    expect(() => e.exportDb()).not.toThrow();
  });

  it('refuses files that are not databases, and keeps the open database', () => {
    const e = sample();
    expect(() => e.openBytes(new TextEncoder().encode('SQLite format 3\u0000' + 'x'.repeat(200)))).toThrowError(/damaged|could not be read/);
    expect(e.isOpen).toBe(true);
    expect(e.schema().objects.length).toBeGreaterThan(0);
    const junk = new Uint8Array(4096);
    junk.set(new TextEncoder().encode('SQLite format 3'), 0);
    junk[16] = 0x10; // 4096
    junk[17] = 0;
    junk.fill(0xff, 100); // a damaged first page
    expect(() => e.openBytes(junk)).toThrowError(/could not be read/);
    expect(e.isOpen).toBe(true);
  });

  it('turns off attaching other files and loading extensions', () => {
    const e = sample();
    expect(e.run("ATTACH DATABASE '/tmp/x.db' AS other").ok).toBe(false);
    expect(e.run("SELECT load_extension('x')").ok).toBe(false);
    expect(e.run('PRAGMA writable_schema = ON; UPDATE sqlite_schema SET name = name').ok).toBe(false);
  });

  it('exports tables and results as CSV and JSON', () => {
    const e = sample();
    const csv = e.exportTable('people', 'csv');
    expect(csv.text.split('\r\n')[0]).toBe('id,name,age,photo');
    expect(csv.text).toContain('1,Ann,31,00ff10');
    expect(csv.rows).toBe(3);
    const json = JSON.parse(e.exportTable('people', 'json').text);
    expect(json[2]).toEqual({ id: 3, name: 'Cy;d', age: 40, photo: null });
    expect(e.exportResult('csv')).toBeNull();
    e.run('SELECT name FROM people WHERE age > 30 ORDER BY name');
    expect(e.exportResult('json')!.text).toBe(JSON.stringify([{ name: 'Ann' }, { name: 'Cy;d' }], null, 2) + '\n');
  });

  it('imports a CSV into a new table with inferred types, in one step', () => {
    const e = sample();
    const r = e.importCsv('scores', 'who;points;ratio\nann;10;1.5\nbob;;2\n"c;d";7;3', true);
    expect(r).toEqual({ rows: 3, columns: 3 });
    expect(e.run('SELECT typeof(points), typeof(ratio), points FROM scores ORDER BY who').grid!.rows).toEqual([['integer', 'real', 10], ['null', 'real', null], ['integer', 'real', 7]]);
    expect(() => e.importCsv('SCORES', 'a\n1', true)).toThrowError(/already exists/);
    expect(() => e.importCsv(' ', 'a\n1', true)).toThrowError(/Enter a name/);
    expect(() => e.importCsv('sqlite_x', 'a\n1', true)).toThrowError(/Enter a name/);
    expect(e.schema().objects.some((o) => o.name === 'scores')).toBe(true);
    // a name with quotes cannot break out of the statement
    e.importCsv('we"ird; DROP TABLE people', 'a b,"c""d"\n1,2', true);
    expect(e.schema().objects.map((o) => o.name)).toContain('people');
    expect(e.schema().objects.find((o) => o.name.startsWith('we'))!.columns.map((c) => c.name)).toEqual(['a b', 'c"d']);
  });

  it('shows no values as markup: text stays text', () => {
    const e = engine();
    e.openEmpty();
    const r = e.run(`SELECT '<img src=x onerror=alert(1)>' AS "<b>x</b>"`);
    expect(r.grid).toEqual({ columns: ['<b>x</b>'], rows: [['<img src=x onerror=alert(1)>']] });
  });
});

describe('robustness and limits (real wasm)', () => {
  function brokenDb(): Uint8Array {
    const e = engine();
    e.openEmpty();
    e.run(`CREATE TABLE gone (a); CREATE TABLE ok (a); INSERT INTO ok VALUES (1);
           CREATE VIEW dead AS SELECT a FROM gone;
           CREATE VIEW fn AS SELECT nofunction(a) AS a FROM ok;
           DROP TABLE gone;`);
    return e.exportDb();
  }

  it('lists a view of a missing table or with an unknown function as broken, without failing the open', () => {
    const e = sample();
    const s = e.openBytes(brokenDb());
    expect(s.objects.find((o) => o.name === 'dead')).toMatchObject({ kind: 'view', columns: [], broken: true });
    expect(s.objects.find((o) => o.name === 'fn')).toMatchObject({ kind: 'view', broken: true });
    expect(s.objects.find((o) => o.name === 'ok')).toMatchObject({ rowCount: 1, broken: false });
    expect(e.dirty).toBe(false);
    expect(e.run('SELECT a FROM ok').grid!.rows).toEqual([[1]]);
  });

  it('keeps the old database, its saved state and its unsaved flag when the new one cannot be swapped in', () => {
    const e = sample();
    e.run("INSERT INTO people (name) VALUES ('Zed')");
    expect(e.dirty).toBe(true);
    const bytes = brokenDb();
    const spy = vi.spyOn(e, 'schema').mockImplementationOnce(() => { throw new Error('boom'); });
    expect(() => e.openBytes(bytes)).toThrowError(/could not be read/);
    spy.mockRestore();
    expect(e.dirty).toBe(true); // still the old database with its own baseline
    expect(e.run('SELECT count(*) FROM people').grid!.rows[0][0]).toBe(4);
    e.exportDb();
    expect(e.dirty).toBe(false);
  });

  it('shows "?" instead of counting past the table budget', () => {
    if (!s3) throw new Error('no wasm');
    const e = new SqliteEngine(s3, { countMaxTables: 2 });
    e.openEmpty();
    e.run('CREATE TABLE a (x); CREATE TABLE b (x); CREATE TABLE c (x); CREATE TABLE d (x)');
    const o = e.schema().objects;
    expect(o.map((t) => t.countSkipped)).toEqual([false, false, true, true]);
    expect(o[2].rowCount).toBeNull();
    const none = new SqliteEngine(s3, { countBudgetMs: -1 });
    none.openEmpty();
    none.run('CREATE TABLE a (x)');
    expect(none.schema().objects[0]).toMatchObject({ rowCount: null, countSkipped: true });
  });

  it('turns runaway growth into SQL errors instead of traps', () => {
    if (!s3) throw new Error('no wasm');
    const e = new SqliteEngine(s3, { maxDbBytes: 1024 * 1024 });
    e.openEmpty();
    e.run('CREATE TABLE big (x)');
    const r = e.run("WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 1000000) INSERT INTO big SELECT printf('%.*c', 500, 'x') FROM c");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/full/i);
    expect(e.run('SELECT 1').ok).toBe(true);
    const z = e.run('SELECT zeroblob(2000000000)');
    expect(z.ok).toBe(false);
    expect(z.error).toMatch(/too big/i);
    expect(e.run('SELECT zeroblob(300000000)').error).toMatch(/too big/i); // above the 256 MB value limit
    expect(e.run('PRAGMA hard_heap_limit').grid!.rows[0][0]).toBe(LIMITS.hardHeapBytes);
  });

  it('refuses VACUUM INTO and keeps plain VACUUM', () => {
    const e = sample();
    for (const sql of ["VACUUM INTO 'x.db'", "  -- c\n vacuum main into 'x'", '/* a */ VACUUM INTO ?1']) {
      const r = e.run(sql);
      expect(r.ok, sql).toBe(false);
      expect(r.error).toMatch(/VACUUM INTO is not available/);
    }
    const v = e.run('VACUUM');
    expect(v.error ?? '').not.toMatch(/VACUUM INTO/);
  });

  it('sorts with the row key as a tie-breaker so pages never repeat or skip rows', () => {
    const e = engine();
    e.openEmpty();
    e.run('CREATE TABLE s (g INTEGER, n INTEGER); WITH RECURSIVE c(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM c WHERE i < 250) INSERT INTO s SELECT 1, i FROM c');
    const seen = new Set<number>();
    for (let p = 0; p < 3; p++) for (const r of e.browse({ table: 's', page: p, filter: '', sort: { column: 'g', dir: 'desc' } }).rows) seen.add(r[1] as number);
    expect(seen.size).toBe(250);
    const first = e.browse({ table: 's', page: 0, filter: '', sort: { column: 'g', dir: 'asc' } });
    expect(first.rows[0][1]).toBe(1);
    e.run('CREATE TABLE w (g, k, PRIMARY KEY (k)) WITHOUT ROWID; INSERT INTO w VALUES (1, \'b\'), (1, \'a\')');
    expect(e.browse({ table: 'w', page: 0, filter: '', sort: { column: 'g', dir: 'asc' } }).rows.map((r) => r[1])).toEqual(['a', 'b']);
  });

  it('refuses a filter that is too long with a clear message', () => {
    const e = sample();
    expect(() => e.browse({ table: 'people', page: 0, filter: 'x'.repeat(LIMITS.maxFilter + 1), sort: null })).toThrowError(/filter text is too long/);
    expect(e.browse({ table: 'people', page: 0, filter: 'x'.repeat(LIMITS.maxFilter), sort: null }).total).toBe(0);
  });

  it('exports CSV with formula protection and a byte order mark only when asked', () => {
    const e = sample();
    e.run("INSERT INTO people (name) VALUES ('=1+1')");
    expect(e.exportTable('people', 'csv').text).toContain(',=1+1,');
    expect(e.exportTable('people', 'csv', { protect: true }).text).toContain(",'=1+1,");
    expect(e.exportTable('people', 'csv').text.charCodeAt(0)).not.toBe(0xfeff);
    expect(e.exportTable('people', 'csv', { bom: true }).text.charCodeAt(0)).toBe(0xfeff);
    e.run("SELECT '=x' AS a");
    expect(e.exportResult('csv', { protect: true, bom: true })!.text).toBe("\uFEFFa\r\n'=x\r\n");
  });

  it('writes infinity as null in JSON', () => {
    const e = engine();
    e.openEmpty();
    e.run('SELECT 1e999 AS big, -1e999 AS small');
    expect(JSON.parse(e.exportResult('json')!.text)).toEqual([{ big: null, small: null }]);
  });

  it('edits keep the storage class, and an empty string can be stored', () => {
    const e = engine();
    e.openEmpty();
    e.run("CREATE TABLE m (v); INSERT INTO m VALUES (5), ('x'), (NULL)");
    e.updateCell('m', 'v', [1], 7);
    e.updateCell('m', 'v', [2], '');
    expect(e.run('SELECT typeof(v), v FROM m ORDER BY rowid').grid!.rows).toEqual([['integer', 7], ['text', ''], ['null', null]]);
    expect(e.insertRow('m', { v: '' })).toBe(1);
    expect(e.run('SELECT typeof(v) FROM m WHERE rowid = 4').grid!.rows[0][0]).toBe('text');
    e.updateCell('m', 'v', [1], 9007199254740993n);
    expect(e.run('SELECT typeof(v), v FROM m WHERE rowid = 1').grid!.rows[0][0]).toBe('integer');
  });

  it('imports CSV without rounding long integers and with blank numeric cells as NULL', () => {
    const e = engine();
    e.openEmpty();
    e.importCsv('t', 'id,n,code\n12345678901234567890,1, 7\n9,  ,8', true);
    expect(e.run('SELECT typeof(id), id, typeof(n), typeof(code), code FROM t ORDER BY rowid').grid!.rows).toEqual([['text', '12345678901234567890', 'integer', 'integer', 7], ['text', '9', 'null', 'integer', 8]]);
  });
});

describe('job protocol over the real engine', () => {
  it('opens a Blob after checking its header, and answers with the dirty flag', async () => {
    const e = sample();
    const bytes = e.exportDb();
    const target = engine();
    const opened = await runSqliteJob({ op: 'open', file: new Blob([bytes as BlobPart]) }, target);
    expect(opened).toMatchObject({ op: 'opened', dirty: false });
    const ran = await runSqliteJob({ op: 'run', sql: "DELETE FROM kv WHERE k = 'a'" }, target);
    expect(ran).toMatchObject({ op: 'run', dirty: true });
    await expect(runSqliteJob({ op: 'open', file: new Blob(['hello world, not a database at all']) }, target)).rejects.toMatchObject({ kind: 'not_sqlite' });
    await expect(runSqliteJob({ op: 'open', file: new Blob([]) }, target)).rejects.toMatchObject({ kind: 'empty' });
    expect(target.isOpen).toBe(true);
  });

  it('turns engine errors into messages', async () => {
    const e = sample();
    await expect(runSqliteJob({ op: 'update', table: 'people', column: 'name', key: [1], value: null }, e)).rejects.toMatchObject({ kind: 'sql_error', message: expect.stringMatching(/NOT NULL/) });
    await expect(runSqliteJob({ op: 'exportResult', format: 'csv' }, e)).rejects.toMatchObject({ kind: 'no_result' });
    const closed = await runSqliteJob({ op: 'close' }, e);
    expect(closed.op).toBe('closed');
    await expect(runSqliteJob({ op: 'schema' }, e)).rejects.toMatchObject({ kind: 'no_db' });
  });
});
