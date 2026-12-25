import { describe, expect, it } from 'vitest';
import { DICTS } from '../../core/i18n/test-dicts';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { NOTES_FAILED, NOTES_OFFLINE, NOTES_TOO_LONG, notesErrorText } from './notes-errors';

const KINDS = ['not-installed', 'interrupted', 'corrupt', 'oom', 'worker_crash', 'load_failed', 'unsupported', 'too-large', 'too-long'];

describe('notesErrorText', () => {
  it('never shows the text of an unknown error', () => {
    expect(notesErrorText(new Error('/home/me/song.mp3'))).toBe(NOTES_FAILED);
    expect(notesErrorText(new ToolError('secret', 'constructor'))).toBe(NOTES_FAILED);
    expect(notesErrorText(null)).toBe(NOTES_FAILED);
  });
  // These texts reach the page through variables, so keys.spec.ts does not see them.
  it('has every text in every language', () => {
    const texts = [NOTES_FAILED, NOTES_OFFLINE, NOTES_TOO_LONG, notesErrorText(new DOMException('x', 'EncodingError')), ...KINDS.map((k) => notesErrorText(new ToolError('x', k)))];
    expect(new Set(texts).size).toBeGreaterThan(8);
    for (const [code, dict] of Object.entries(DICTS)) if (dict) for (const t of texts) expect(dict[t], `${code}: ${t}`).toBeTruthy();
  });
});
