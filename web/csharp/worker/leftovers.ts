/** What a program leaves behind without going through Console.Out: raw bytes on its standard output, and files. */
import { DataFile, SANDBOX_LIMITS as LIMITS } from '../../src/app/core/sandbox/sandbox-model';

/** The part of Emscripten's file system that is used here. It still works after .NET has ended. */
export interface FileSystem {
  readdir(path: string): string[];
  lstat(path: string): { mode: number; size: number };
  isFile(mode: number): boolean;
  readFile(path: string): Uint8Array;
}

/** Turns bytes into text, a line at a time (or 4096 bytes, when the line is longer). */
export class ByteText {
  private readonly decoder = new TextDecoder();
  private bytes: number[] = [];

  /** The text to show now, or '' while the line goes on. */
  add(byte: unknown): string {
    if (typeof byte !== 'number') return '';
    this.bytes.push(byte);
    return byte === 10 || this.bytes.length >= 4096 ? this.take() : '';
  }

  /** Whatever is waiting. A character that is not complete yet stays. */
  take(): string {
    if (this.bytes.length === 0) return '';
    const text = this.decoder.decode(new Uint8Array(this.bytes), { stream: true });
    this.bytes = [];
    return text;
  }
}

/** The files in /out, within the limits. Read past .NET, so they are there after Environment.Exit or a crash too. Links and folders are left out. */
export function takeFiles(fs: FileSystem): { files: DataFile[]; skipped: number } {
  const files: DataFile[] = [];
  let skipped = 0;
  let total = 0;
  let names: string[] = [];
  try {
    names = fs.readdir('/out').filter((n) => n !== '.' && n !== '..').sort();
  } catch {
    /* the program removed the folder */
  }
  for (const name of names) {
    try {
      const { mode, size } = fs.lstat(`/out/${name}`);
      if (!fs.isFile(mode)) continue;
      if (files.length >= LIMITS.maxOutputFiles || size > LIMITS.maxOutputFileBytes || total + size > LIMITS.maxOutputTotalBytes) {
        skipped++;
        continue;
      }
      files.push({ name, data: fs.readFile(`/out/${name}`).slice().buffer as ArrayBuffer });
      total += size;
    } catch {
      skipped++;
    }
  }
  return { files, skipped };
}
