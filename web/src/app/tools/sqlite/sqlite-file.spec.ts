import { downloadDbName, hasSqliteHeader, validateDbFile } from './sqlite-file';
import { LIMITS, SqliteError } from './sqlite-model';

const header = (page = 4096) => {
  const b = new Uint8Array(100);
  b.set(new TextEncoder().encode('SQLite format 3'), 0);
  b[16] = page >> 8;
  b[17] = page & 255;
  return b;
};

describe('database file checks', () => {
  it('accepts the 16-byte header', () => {
    expect(hasSqliteHeader(header())).toBe(true);
    expect(() => validateDbFile(header())).not.toThrow();
    expect(() => validateDbFile(header(1), 1000)).not.toThrow(); // 1 means 65536
  });

  it('needs the NUL after the text', () => {
    const b = header();
    b[15] = 0x20;
    expect(hasSqliteHeader(b)).toBe(false);
    expect(() => validateDbFile(b)).toThrowError(/not a SQLite database/);
  });

  it('refuses other files, empty files and files that are too big', () => {
    expect(() => validateDbFile(new TextEncoder().encode('PK\u0003\u0004 not a database file'))).toThrowError(SqliteError);
    expect(() => validateDbFile(new Uint8Array(0))).toThrowError(/empty/);
    expect(() => validateDbFile(header(), LIMITS.maxFile + 1)).toThrowError(/256 MB/);
    expect(() => validateDbFile(header(), LIMITS.maxFile)).not.toThrow();
    expect(() => validateDbFile(header().slice(0, 15))).toThrowError(/not a SQLite database/);
  });

  it('refuses an impossible page size', () => {
    expect(() => validateDbFile(header(1000))).toThrowError(/damaged/);
    expect(() => validateDbFile(header(256))).toThrowError(/damaged/);
    expect(() => validateDbFile(header(0))).toThrowError(/damaged/);
  });

  it('names downloads', () => {
    expect(downloadDbName('my data.sqlite3')).toBe('my data.db');
    expect(downloadDbName('a/b:c.db')).toBe('a_b_c.db');
    expect(downloadDbName('.db')).toBe('database.db');
    expect(downloadDbName('x.csv')).toBe('x.csv.db');
  });
});
