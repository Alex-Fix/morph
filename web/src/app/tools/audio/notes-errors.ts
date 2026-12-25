import { ToolError } from '../../core/tool-runner/tool-runner';
import { SttInputError } from './stt-audio';

export const NOTES_TOO_LONG = 'Notes can be found in up to 10 minutes of sound at a time. Select a shorter part above and try again.';
export const NOTES_OFFLINE = 'You are offline and the engine that finds notes is not saved on this device yet. Connect to the internet and try again. After that it works offline too.';

const TEXT: Record<string, string> = {
  'not-installed': 'The model that finds notes is not installed on this server.',
  interrupted: 'The download was interrupted. Check your connection and try again.',
  load_failed: 'The download was interrupted. Check your connection and try again.',
  corrupt: 'A downloaded file was incomplete or damaged. Try again.',
  oom: 'This device ran out of memory. Select a shorter part, or close other tabs, and try again.',
  worker_crash: 'This device ran out of memory. Select a shorter part, or close other tabs, and try again.',
  unsupported: 'This browser cannot find notes. It needs WebAssembly.',
  'too-large': 'This file is too large to open in the browser. Cut it into parts shorter than 2 hours first.',
  'too-long': NOTES_TOO_LONG,
};
const DECODE = 'This sound could not be read by the browser. Try another file or convert it to MP3 or WAV first.';
export const NOTES_FAILED = 'Finding notes did not work. Nothing was uploaded. Try again.';

/** A message that is safe to show, for any error that reaches the panel. */
export function notesErrorText(e: unknown): string {
  // Its own texts name the reason (an empty part, 2 hours); only the one about the size speaks of transcribing.
  if (e instanceof SttInputError) return e.kind === 'too-large' ? TEXT['too-large'] : e.message;
  if (['EncodingError', 'NotSupportedError'].includes((e as { name?: string } | null)?.name ?? '')) return DECODE;
  return (e instanceof ToolError && Object.hasOwn(TEXT, e.kind) && TEXT[e.kind]) || NOTES_FAILED;
}
