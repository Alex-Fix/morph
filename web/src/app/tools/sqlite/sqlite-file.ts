import { ERR, LIMITS, SqliteError } from './sqlite-model';

/** The first 16 bytes of every SQLite database: "SQLite format 3" and a NUL. */
const MAGIC = [0x53, 0x51, 0x4c, 0x69, 0x74, 0x65, 0x20, 0x66, 0x6f, 0x72, 0x6d, 0x61, 0x74, 0x20, 0x33, 0x00];

export function hasSqliteHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 16 && MAGIC.every((b, i) => bytes[i] === b);
}

/** Throws a message safe to show when the file cannot be a database we open. Only the size and the first 18 bytes (`bytes` may be just the start of the file) are looked at. */
export function validateDbFile(bytes: Uint8Array, size: number = bytes.length): void {
  if (size === 0) throw new SqliteError(ERR.empty, 'empty');
  if (size > LIMITS.maxFile) throw new SqliteError(ERR.tooBig, 'too_big');
  if (!hasSqliteHeader(bytes)) throw new SqliteError(ERR.notDb, 'not_sqlite');
  // The page size lives at offset 16 (a power of two from 512 to 32768, or 1 for 65536).
  if (bytes.length >= 18) {
    const page = (bytes[16] << 8) | bytes[17];
    const ok = page === 1 || (page >= 512 && page <= 32768 && (page & (page - 1)) === 0);
    if (!ok) throw new SqliteError(ERR.damaged, 'damaged');
  }
}

export const DB_EXTENSIONS = ['.db', '.sqlite', '.sqlite3', '.db3'] as const;

/** A name for the download: keep the stem, always end in .db. */
export function downloadDbName(name: string): string {
  const stem = name.replace(/\.(db|sqlite3?|db3)$/i, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim() || 'database';
  return `${stem}.db`;
}
