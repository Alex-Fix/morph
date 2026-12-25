import { describe, expect, it } from 'vitest';
import { ToolError } from '../../core/tool-runner/tool-runner';
import { DICTS } from '../../core/i18n/test-dicts';
import { SPEECH_MODELS, failureText } from '../../core/speech/speech-models';
import { SttInputError, checkInput } from './stt-audio';
import { classifyWorkerError, engineSupport, sttErrorText, sttErrorTexts } from './stt-errors';
import { isSttEvent } from './stt-protocol';

describe('classifyWorkerError', () => {
  it('spots a model that is missing on the server', () => {
    expect(classifyWorkerError(new Error('`env.allowRemoteModels=false` and file was not found locally at "/models/whisper-tiny/config.json".'))).toBe('not-installed');
    expect(classifyWorkerError(new Error('Could not locate file: "x" (404)'))).toBe('not-installed');
  });
  it('spots memory trouble', () => {
    expect(classifyWorkerError(new RangeError('Array buffer allocation failed'))).toBe('oom');
    expect(classifyWorkerError(new Error('Aborted(OOM)'))).toBe('oom');
  });
  it('spots a runtime that did not load, and falls back', () => {
    expect(classifyWorkerError(new TypeError('Failed to fetch dynamically imported module: /ort/x.mjs'))).toBe('engine');
    expect(classifyWorkerError(new Error('something odd'))).toBe('failed');
    expect(classifyWorkerError('plain string')).toBe('failed');
  });
});

describe('sttErrorText', () => {
  it('shows input errors as they are and maps tool kinds', () => {
    expect(sttErrorText(new SttInputError('too-long', 'This sound is longer than 2 hours.'))).toBe('This sound is longer than 2 hours.');
    expect(sttErrorText(new ToolError('x', 'not-installed'))).toBe('The speech model is not installed on this server.');
    expect(sttErrorText(new ToolError('The tool stopped unexpectedly.', 'worker_crash'))).toBe(sttErrorTexts.oom);
    expect(sttErrorText(new ToolError('The tool stopped unexpectedly.', 'load_failed'))).toBe(sttErrorTexts.engine);
    expect(sttErrorText(new ToolError('weird', 'unknown'))).toBe(sttErrorTexts.failed);
    expect(sttErrorText(null)).toBe(sttErrorTexts.failed);
    expect(sttErrorText(new DOMException('Unable to decode audio data', 'EncodingError'))).toBe(sttErrorTexts.decode);
  });
  it('never leaks a path or raw error text', () => {
    for (const t of Object.values(sttErrorTexts)) expect(t).not.toMatch(/\/models|http|Error:/);
  });
});

describe('support and events', () => {
  it('needs WebAssembly, the Cache API and workers', () => {
    expect(engineSupport({ WebAssembly: {}, caches: {}, Worker: class {} })).toBe(true);
    expect(engineSupport({ WebAssembly: {}, Worker: class {} })).toBe(false);
    expect(engineSupport({})).toBe(false);
  });
  it('recognises worker events', () => {
    expect(isSttEvent({ type: 'partial', chunk: 1, text: 'x' })).toBe(true);
    expect(isSttEvent({ type: 'nope' })).toBe(false);
    expect(isSttEvent(null)).toBe(false);
  });
});

describe('translations of texts chosen at run time', () => {
  const needed = [
    ...Object.values(sttErrorTexts),
    ...(['not-installed', 'interrupted', 'storage', 'unsupported', 'corrupt'] as const).map(failureText),
    ...SPEECH_MODELS.flatMap((m) => [m.name, m.hint]),
    'Reading the sound…', 'Loading the speech model…', 'Transcribing…',
    'This file is empty.', 'This file is too large to transcribe in the browser. Cut it into parts shorter than 2 hours first.',
    'This sound is longer than 2 hours. Select a shorter part (or cut the file) and try again.',
    'The selected part is empty. Choose a longer part of the sound.', 'This browser cannot read audio here. Try a current version of Chrome, Firefox or Safari.',
    'No speech was found in this part. Check the language, or choose a part with speech.', 'Could not copy. Select the text and copy it yourself.',
  ];
  it('exist in every language, because the pages look them up by variable', () => {
    for (const l of ['pl', 'uk', 'de', 'es', 'fr', 'pt', 'it', 'tr'] as const)
      for (const t of needed) expect(DICTS[l]![t], `${l}: ${t}`).toBeTruthy();
  });
  it('match the messages the code throws', () => {
    const msgs = [() => checkInput(0, 1), () => checkInput(2e9, 1), () => checkInput(1, 3 * 3600)].map((f) => { try { f(); return ''; } catch (e) { return (e as Error).message; } });
    for (const m of msgs) expect(needed).toContain(m);
  });
});
