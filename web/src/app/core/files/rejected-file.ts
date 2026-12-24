import { I18n } from '../i18n/i18n.service';

/** How many refused files are named before the rest is only counted. */
const MAX_LISTED = 3;

export interface RejectedFile {
  /** Empty for a pasted image, which has no name. */
  name: string;
  /** Why, already translated. */
  reason: string;
}

/**
 * The message for a file that could not be opened: which file, why (already translated), and what is still open. For the screen only:
 * file names never go to stats.
 */
export function rejectedFileText(i18n: I18n, name: string, reason: string, stillOpen?: string): string {
  const shown = (n: string) => n || i18n.t('Pasted image');
  const parts = [i18n.t('“{name}” was not opened.', { name: shown(name) }), reason];
  if (stillOpen !== undefined) parts.push(i18n.t('“{name}” is still open.', { name: shown(stillOpen) }));
  return parts.join(' ');
}

/** The same for a list of files, one per line. The files that were fine are in the list on the page. Null when none was refused. */
export function rejectedFilesText(i18n: I18n, files: readonly RejectedFile[]): string | null {
  if (files.length === 0) return null;
  const lines = files.slice(0, MAX_LISTED).map((f) => rejectedFileText(i18n, f.name, f.reason));
  if (files.length > MAX_LISTED) lines.push(i18n.t('and {n} more', { n: files.length - MAX_LISTED }));
  return lines.join('\n');
}
