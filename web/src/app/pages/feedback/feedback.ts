/** Pure rules for the feedback form. They mirror the server's limits (server/.../FeedbackValidator.cs). */
export const MIN_MESSAGE = 10;
export const MAX_MESSAGE = 2000;
export const MAX_CONTACT = 200;

// Control characters other than line breaks and tabs, and text-direction overrides. Same rule as the server.
// eslint-disable-next-line no-control-regex
const BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/;

export type FeedbackKind = 'bug' | 'feature';

export interface FeedbackDraft { kind: FeedbackKind; message: string; contact: string }

/** Returns a message for the first problem, or null when the draft can be sent. */
export function draftProblem(d: FeedbackDraft): string | null {
  const m = d.message.trim();
  if (m.length < MIN_MESSAGE) return `Please write at least ${MIN_MESSAGE} characters so we can understand it.`;
  if (m.length > MAX_MESSAGE) return `Please keep it under ${MAX_MESSAGE} characters.`;
  if (BAD.test(d.message) || BAD.test(d.contact)) return 'Please remove special control or text-direction characters.';
  if (d.contact.trim().length > MAX_CONTACT) return `The contact detail is too long (limit ${MAX_CONTACT} characters).`;
  return null;
}

/** Keeps only the first path segment of a Morph address, or null if it is not a plain page path. */
export function pageOf(url: string | null | undefined): string | null {
  if (!url) return null;
  const seg = '/' + (url.split(/[?#]/)[0].split('/').filter(Boolean)[0] ?? '');
  return /^\/[a-z0-9-]{0,32}$/.test(seg) ? seg : null;
}

export interface FeedbackBody { kind: FeedbackKind; message: string; contact?: string; appVersion: string; page?: string; website: string }

export function buildBody(d: FeedbackDraft, appVersion: string, page: string | null, trap: string): FeedbackBody {
  const contact = d.contact.trim();
  return { kind: d.kind, message: d.message.trim(), contact: contact || undefined, appVersion, page: page ?? undefined, website: trap };
}
