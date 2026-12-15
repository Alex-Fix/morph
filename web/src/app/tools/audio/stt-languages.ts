/** Languages that can be spoken in the sound. Shown by their own names, so they are not translated. */
export interface SpokenLanguage { code: string; name: string }

export const SPOKEN_LANGUAGES: readonly SpokenLanguage[] = [
  { code: 'en', name: 'English' }, { code: 'pl', name: 'Polski' }, { code: 'uk', name: 'Українська' }, { code: 'de', name: 'Deutsch' },
  { code: 'es', name: 'Español' }, { code: 'fr', name: 'Français' }, { code: 'pt', name: 'Português' }, { code: 'it', name: 'Italiano' },
  { code: 'tr', name: 'Türkçe' }, { code: 'nl', name: 'Nederlands' }, { code: 'cs', name: 'Čeština' }, { code: 'sv', name: 'Svenska' },
  { code: 'ru', name: 'Русский' }, { code: 'zh', name: '中文' }, { code: 'ja', name: '日本語' }, { code: 'ko', name: '한국어' },
  { code: 'ar', name: 'العربية' }, { code: 'hi', name: 'हिन्दी' }, { code: 'id', name: 'Bahasa Indonesia' }, { code: 'vi', name: 'Tiếng Việt' },
  { code: 'el', name: 'Ελληνικά' }, { code: 'he', name: 'עברית' }, { code: 'ro', name: 'Română' }, { code: 'hu', name: 'Magyar' },
  { code: 'da', name: 'Dansk' }, { code: 'fi', name: 'Suomi' }, { code: 'no', name: 'Norsk' }, { code: 'bg', name: 'Български' },
  { code: 'sk', name: 'Slovenčina' }, { code: 'hr', name: 'Hrvatski' },
];

/** '' means detect the language from the sound. Anything not in the list is treated the same. */
export const AUTO_LANGUAGE = '';
export const isSpokenLanguage = (code: string): boolean => SPOKEN_LANGUAGES.some((l) => l.code === code);
export const languageForJob = (code: string): string | null => (isSpokenLanguage(code) ? code : null);

/** The language's own name, or its code when it is not in the list (Whisper knows about 100 languages). */
export const languageName = (code: string): string => SPOKEN_LANGUAGES.find((l) => l.code === code)?.name ?? code.toUpperCase();
