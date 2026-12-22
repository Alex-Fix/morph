import { SANDBOX_LIMITS as LIMITS } from './sandbox-model';

/**
 * A safe file name for the in-memory /data folder: no folders, no ".." or hidden dot names, no control characters,
 * no invisible marks that change the reading direction (they can make "fdp.exe" look like "exe.pdf"),
 * at most 100 characters, and unique among the names already taken (a number is added before the extension).
 */
export function dataFileName(raw: string, taken: ReadonlySet<string> = new Set()): string {
  let name = raw.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  name = name.replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, '_').trim().replace(/^\.+/, '');
  if (name === '') name = 'file';
  if (name.length > 100) {
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 && name.length - dot <= 12 ? name.slice(dot) : '';
    name = name.slice(0, 100 - ext.length) + ext;
  }
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; ; i++) {
    const c = `${stem}-${i}${ext}`;
    if (!taken.has(c)) return c;
  }
}

export interface PickedFile { name: string; size: number }

/** Which of the picked files fit the limits. `rejected` counts the ones left out, `reason` says why the first one was. */
export function acceptDataFiles(
  existing: readonly PickedFile[],
  picked: readonly PickedFile[],
): { accepted: PickedFile[]; rejected: number; reason: 'too_many' | 'too_big' | 'total' | null } {
  const accepted: PickedFile[] = [];
  let rejected = 0;
  let reason: 'too_many' | 'too_big' | 'total' | null = null;
  let total = existing.reduce((n, f) => n + f.size, 0);
  let count = existing.length;
  for (const f of picked) {
    const why = count >= LIMITS.maxInputFiles ? 'too_many' : f.size > LIMITS.maxInputFileBytes ? 'too_big' : total + f.size > LIMITS.maxInputTotalBytes ? 'total' : null;
    if (why) {
      rejected++;
      reason ??= why;
      continue;
    }
    accepted.push(f);
    total += f.size;
    count++;
  }
  return { accepted, rejected, reason };
}
