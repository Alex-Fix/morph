import { feedback } from './feedback';
import { offline } from './offline';
import { open } from './open';
import { privacy } from './privacy';
import { shell } from './shell';

/** Everything for this language. Loaded only when the language is used. */
export const dict: Readonly<Record<string, string>> = { ...shell, ...open, ...offline, ...privacy, ...feedback };
