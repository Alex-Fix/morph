import { I18n } from '../i18n/i18n.service';

/**
 * The message for a file that could not be opened: which file, why (already translated), and what is still open. For the screen only:
 * file names never go to stats.
 */
export function rejectedFileText(i18n: I18n, name: string, reason: string, stillOpen?: string): string {
  const parts = [i18n.t('“{name}” was not opened.', { name }), reason];
  if (stillOpen !== undefined) parts.push(i18n.t('“{name}” is still open.', { name: stillOpen }));
  return parts.join(' ');
}
