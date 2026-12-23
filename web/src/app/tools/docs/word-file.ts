import type { I18n } from '../../core/i18n/i18n.service';

export const WORD_ACCEPT = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Why a file was not taken, and which one is still there: the one chosen before does not go away. Null for a .docx. */
export function refusal(i18n: I18n, file: File, kept: File | null): string | null {
  if (/\.docx$/i.test(file.name)) return null;
  return [
    i18n.t('{name} was not opened.', { name: file.name }),
    i18n.t('Choose a .docx file. Older .doc files are not supported; save it as .docx first.'),
    ...(kept ? [i18n.t('{name} is still selected.', { name: kept.name })] : []),
  ].join(' ');
}
