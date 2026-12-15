import { open } from './open';
import { shell } from './shell';
import { offline } from './offline';
import { privacy } from './privacy';
import { feedback } from './feedback';

/** Everything for this language. Loaded only when the language is used. */
export const dict: Readonly<Record<string, string>> = { ...shell, ...open, ...offline, ...privacy, ...feedback };
