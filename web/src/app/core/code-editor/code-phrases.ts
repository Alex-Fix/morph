import type { Translator } from './code-keys';

/**
 * CodeMirror's own texts (search panel, go to line, screen reader announcements), translated through its `phrases`
 * facet. Pure. The keys on the left are CodeMirror's English phrases; "$" is filled in by CodeMirror.
 */
export function codePhrases(i18n: Translator): Record<string, string> {
  return {
    'Find': i18n.t('Find'),
    'Replace': i18n.t('Replace'),
    'next': i18n.t('next'),
    'previous': i18n.t('previous'),
    'all': i18n.t('all'),
    'match case': i18n.t('match case'),
    'regexp': i18n.t('regexp'),
    'by word': i18n.t('by word'),
    'replace': i18n.t('replace'),
    'replace all': i18n.t('replace all'),
    'close': i18n.t('close'),
    'Go to line': i18n.t('Go to line'),
    'go': i18n.t('go'),
    'current match': i18n.t('current match'),
    'on line': i18n.t('on line'),
    'replaced $ matches': i18n.t('replaced $ matches'),
    'replaced match on line $': i18n.t('replaced match on line $'),
    'Selection deleted': i18n.t('Selection deleted'),
    'Control character': i18n.t('Control character'),
  };
}

/** The CodeMirror phrases this map covers, for the spec. */
export const PHRASE_KEYS = Object.keys(codePhrases({ t: (s) => s }));
