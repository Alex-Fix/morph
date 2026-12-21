import { buildBrowse, buildCount, buildCreateTable, buildDelete, buildInsert, buildUpdate, keyWhere, likePattern, quoteIdent, quoteString } from './sql-build';

describe('quoting', () => {
  it('doubles quotes in identifiers and strings', () => {
    expect(quoteIdent('a"b')).toBe('"a""b"');
    expect(quoteIdent('x; DROP TABLE t')).toBe('"x; DROP TABLE t"');
    expect(quoteIdent('a\u0000b')).toBe('"ab"');
    expect(quoteString("it's")).toBe("'it''s'");
  });

  it('escapes LIKE wildcards', () => {
    expect(likePattern('50%_a\\')).toBe('%50\\%\\_a\\\\%');
  });
});

describe('browse statements', () => {
  const base = { table: 't"1', columns: ['a', 'b"c'], keySelect: ['rowid'], filter: '', limit: 100, offset: 200 };

  it('selects the key first and binds limit and offset', () => {
    const q = buildBrowse(base);
    expect(q.sql).toBe('SELECT rowid, "a", "b""c" FROM "t""1" LIMIT ? OFFSET ?');
    expect(q.params).toEqual([100, 200]);
  });

  it('puts the filter in bound parameters, never in the text', () => {
    const q = buildBrowse({ ...base, filter: "x' OR 1=1 --" });
    expect(q.sql).not.toContain('OR 1=1');
    expect(q.sql).toContain(`CAST("a" AS TEXT) LIKE ? ESCAPE '\\' OR CAST("b""c" AS TEXT) LIKE ? ESCAPE '\\'`);
    expect(q.params).toEqual(["%x' OR 1=1 --%", "%x' OR 1=1 --%", 100, 200]);
  });

  it('sorts only by a known column', () => {
    expect(buildBrowse({ ...base, sort: { column: 'a', dir: 'desc' } }).sql).toContain('ORDER BY "a" DESC LIMIT');
    expect(buildBrowse({ ...base, sort: { column: 'zzz"; DROP', dir: 'asc' } }).sql).not.toContain('ORDER BY');
  });

  it('counts with the same filter', () => {
    const c = buildCount({ table: 't', columns: ['a'], filter: ' hi ' });
    expect(c.sql).toBe(`SELECT count(*) FROM "t" WHERE CAST("a" AS TEXT) LIKE ? ESCAPE '\\'`);
    expect(c.params).toEqual(['%hi%']);
  });
});

describe('edit statements', () => {
  it('uses the rowid or the primary key columns as parameters', () => {
    expect(keyWhere({ columns: ['rowid'], rowid: true, alias: 'rowid' })).toBe('rowid = ?');
    expect(keyWhere({ columns: ['a', 'b'], rowid: false })).toBe('"a" = ? AND "b" = ?');
    expect(buildUpdate('t', 'c"', { columns: ['_rowid_'], rowid: true, alias: '_rowid_' })).toBe('UPDATE "t" SET "c""" = ? WHERE _rowid_ = ?');
    expect(buildDelete('t', { columns: ['id'], rowid: false })).toBe('DELETE FROM "t" WHERE "id" = ?');
  });

  it('inserts only the given columns, or the defaults', () => {
    expect(buildInsert('t', ['a', 'b'])).toBe('INSERT INTO "t" ("a", "b") VALUES (?, ?)');
    expect(buildInsert('t', [])).toBe('INSERT INTO "t" DEFAULT VALUES');
  });

  it('builds CREATE TABLE with quoted names', () => {
    expect(buildCreateTable('t', [{ name: 'a b', type: 'INTEGER' }, { name: 'c', type: 'TEXT' }])).toBe('CREATE TABLE "t" ("a b" INTEGER, "c" TEXT)');
  });
});

describe('browse tie-breaker', () => {
  const base = { table: 't', columns: ['a'], keySelect: ['rowid'], filter: '', limit: 10, offset: 0 };
  it('adds the row key after the sort column', () => {
    expect(buildBrowse({ ...base, tieBreak: ['rowid'], sort: { column: 'a', dir: 'desc' } }).sql).toContain('ORDER BY "a" DESC, rowid LIMIT');
    expect(buildBrowse({ ...base, tieBreak: ['"k1"', '"k2"'], sort: { column: 'a', dir: 'asc' } }).sql).toContain('ORDER BY "a" ASC, "k1", "k2" LIMIT');
  });
  it('adds nothing without a sort or a key', () => {
    expect(buildBrowse({ ...base, tieBreak: ['rowid'] }).sql).not.toContain('ORDER BY');
    expect(buildBrowse({ ...base, sort: { column: 'a', dir: 'asc' } }).sql).toContain('ORDER BY "a" ASC LIMIT');
  });
});
