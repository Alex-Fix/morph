import { describe, expect, it } from 'vitest';
import { AUTO_LANGUAGE, SPOKEN_LANGUAGES, isSpokenLanguage, languageForJob, languageName } from './stt-languages';

describe('stt-languages', () => {
  it('shows each language by its own name', () => {
    expect(languageName('pl')).toBe('Polski');
    expect(languageName('ja')).toBe('日本語');
    expect(languageName('ar')).toBe('العربية');
  });
  it('shows the code for a language that is not listed', () => {
    expect(languageName('cy')).toBe('CY');
  });
  it('lists the common languages from the brief', () => {
    for (const code of ['en', 'pl', 'uk', 'de', 'es', 'fr', 'pt', 'it', 'tr', 'nl', 'cs', 'sv', 'ru', 'zh', 'ja', 'ko', 'ar', 'hi']) expect(isSpokenLanguage(code), code).toBe(true);
    expect(SPOKEN_LANGUAGES.every((l) => l.name.trim() === l.name && l.name.length > 1)).toBe(true);
  });
  it('maps the choice to a job value and never forwards a made-up code', () => {
    expect(languageForJob(AUTO_LANGUAGE)).toBeNull();
    expect(languageForJob('pl')).toBe('pl');
    expect(languageForJob('xx<script>')).toBeNull();
  });
});
