interface FileInfo { name: string; type: string }

/** The file to open where only one fits: the first one the tool takes, else the first, whose message then says what is wrong. */
export function firstFile<T extends FileInfo>(files: readonly T[], accepts: (file: T) => boolean): T | undefined {
  return files.find(accepts) ?? files[0];
}
