import { looksReadOnly, splitStatements } from './sql-split';

describe('splitStatements', () => {
  it('splits on semicolons and trims', () => {
    expect(splitStatements('SELECT 1; SELECT 2;\n')).toEqual(['SELECT 1', 'SELECT 2']);
  });

  it('keeps a last statement without a semicolon', () => {
    expect(splitStatements('SELECT 1; SELECT 2')).toEqual(['SELECT 1', 'SELECT 2']);
  });

  it('ignores semicolons in strings, quoted names and comments', () => {
    const sql = `INSERT INTO t VALUES ('a;b', 'it''s;'); SELECT "x;y", [p;q], \`r;s\` -- no; split\n; /* a; b */ SELECT 3`;
    expect(splitStatements(sql)).toEqual([`INSERT INTO t VALUES ('a;b', 'it''s;')`, 'SELECT "x;y", [p;q], `r;s` -- no; split', '/* a; b */ SELECT 3']);
  });

  it('drops empty statements and comment-only text', () => {
    expect(splitStatements(';;  ; -- nothing\n; /* x */')).toEqual([]);
    expect(splitStatements('')).toEqual([]);
  });

  it('keeps a trigger body in one statement', () => {
    const trigger = 'CREATE TRIGGER tr AFTER INSERT ON t BEGIN UPDATE t SET a = 1; INSERT INTO log VALUES (1); END';
    expect(splitStatements(`${trigger}; SELECT 1;`)).toEqual([trigger, 'SELECT 1']);
    expect(splitStatements(`CREATE TEMP TRIGGER x AFTER DELETE ON t BEGIN SELECT CASE WHEN 1 THEN 2 END; END;SELECT 2`)).toEqual([
      'CREATE TEMP TRIGGER x AFTER DELETE ON t BEGIN SELECT CASE WHEN 1 THEN 2 END; END',
      'SELECT 2',
    ]);
  });

  it('does not treat BEGIN TRANSACTION as a trigger', () => {
    expect(splitStatements('BEGIN; INSERT INTO t VALUES (1); COMMIT;')).toEqual(['BEGIN', 'INSERT INTO t VALUES (1)', 'COMMIT']);
  });

  it('copes with an unterminated string', () => {
    expect(splitStatements("SELECT 'abc; SELECT 2")).toEqual(["SELECT 'abc; SELECT 2"]);
  });
});

describe('looksReadOnly', () => {
  it('knows reading statements, also after comments', () => {
    expect(looksReadOnly('  select 1')).toBe(true);
    expect(looksReadOnly('-- x\nWITH a AS (SELECT 1) SELECT * FROM a')).toBe(true);
    expect(looksReadOnly('/* c */ EXPLAIN SELECT 1')).toBe(true);
    expect(looksReadOnly('DELETE FROM t')).toBe(false);
    expect(looksReadOnly('')).toBe(false);
  });
});
