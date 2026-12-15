/** The steps of the interactive guide, and the pure rules for tracking progress. */
export const GUIDE_KEY = 'morph.guide';

/** Steps that Morph can see for itself. Everything else is ticked by the person. */
export type AutoCheck = 'tour' | 'favorite' | 'theme' | 'offline' | 'installed';

export interface GuideStep {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly link?: { readonly to: string; readonly label: string };
  readonly auto?: AutoCheck;
}

export const STEPS: readonly GuideStep[] = [
  { id: 'tour', title: 'Take the guided tour', body: 'A 5-stop walk through the real screen: search, tools, favorites, themes and feedback. Use Next, or the keyboard; Esc stops it.', auto: 'tour' },
  { id: 'find', title: 'Find a tool', body: 'The home page lists every tool. Type in the search box to narrow it down, for example "pdf" or "json". On a phone, open the Menu at the top.', link: { to: '/', label: 'Open the tool list' } },
  { id: 'quick', title: 'Jump with the keyboard', body: 'Press Ctrl+K (⌘K on a Mac) anywhere to open quick open: type part of a tool name, use the arrow keys and press Enter. Results from JSON, YAML, Encode and Hash have a “Send to…” menu that passes the text to the next tool, in memory only.' },
  { id: 'convert', title: 'Convert a file', body: 'Choose or drop a file and pick what to turn it into. It never leaves your device, so even large or private files are fine. Try a photo in the Image toolkit.', link: { to: '/image', label: 'Open the Image toolkit' } },
  { id: 'json', title: 'Try a tool right here', body: 'Paste some JSON below and format it. This is the same code the JSON tool uses.' },
  { id: 'favorite', title: 'Pin your favorites', body: 'Select the star next to a tool in the sidebar (or on the home page) to keep it at the top. Morph also remembers recently used tools.', link: { to: '/', label: 'Pick a favorite' }, auto: 'favorite' },
  { id: 'theme', title: 'Choose a look', body: 'Auto follows your device. Pick Light, Dark or another theme here; it is remembered on this device only.', auto: 'theme' },
  { id: 'offline', title: 'Use it offline', body: 'After the first visit Morph keeps working without a connection, for the tools you have opened. Turn on airplane mode and reload to see for yourself.', auto: 'offline' },
  { id: 'install', title: 'Install it like an app', body: 'In Chrome or Edge use the install icon in the address bar; on iPhone use Share, then Add to Home Screen. Morph then opens in its own window.', auto: 'installed' },
  { id: 'privacy', title: 'Check what is shared', body: 'Files and text never leave your browser. Morph can send anonymous usage numbers (no file names or content). You decide:' },
  { id: 'feedback', title: 'Tell us what is missing', body: 'Found a bug or want a tool added? Send it from the feedback page.', link: { to: '/feedback', label: 'Open feedback' } },
];

/** Short how-tos for common jobs. Not tracked as progress; each links to the tool that does it. */
export interface Recipe {
  readonly id: string;
  readonly title: string;
  readonly steps: readonly [string, string, string];
  readonly link: { readonly to: string; readonly label: string };
}

export const RECIPES: readonly Recipe[] = [
  { id: 'shrink-photo', title: 'Shrink a photo for e-mail', steps: ['Choose the photo and open the Resize & compress tab.', 'Set the width to about 1600 and leave the height empty. Pick JPEG and a quality around 75%.', 'Check the new size, then download the photo.'], link: { to: '/photo', label: 'Open the Image toolkit' } },
  { id: 'remove-location', title: 'Remove the location from a photo', steps: ['Choose the photo and pick the Remove metadata tool.', 'Read what the photo hides, such as where and with what it was taken.', 'Select Remove metadata, then download the clean copy and share that one instead.'], link: { to: '/photo', label: 'Open the Image toolkit' } },
  { id: 'merge-pdfs', title: 'Merge PDFs into one', steps: ['Pick Merge and choose the PDF files.', 'Move the files up or down until they are in the order you want.', 'Select Merge PDFs and download the result.'], link: { to: '/pdf', label: 'Open PDF merge & split' } },
  { id: 'small-gif', title: 'Make a GIF much smaller', steps: ['Choose the GIF in the Video converter.', 'Pick MP4 or WebM. A short video is often many times smaller than the same GIF.', 'Convert it, watch the preview and download it.'], link: { to: '/video', label: 'Open the Video converter' } },
];

const IDS: ReadonlySet<string> = new Set(STEPS.map((s) => s.id));

/** Reads the stored list of finished step ids, dropping anything unknown or repeated. */
export function parseDone(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const out: string[] = [];
    for (const v of data) if (typeof v === 'string' && IDS.has(v) && !out.includes(v)) out.push(v);
    return out;
  } catch {
    return [];
  }
}

export function toggleDone(done: readonly string[], id: string): string[] {
  if (!IDS.has(id)) return [...done];
  return done.includes(id) ? done.filter((x) => x !== id) : [...done, id];
}

export type AutoState = Readonly<Record<AutoCheck, boolean>>;

/** A step counts when the person ticked it, or when Morph can see it has happened. */
export function isDone(step: GuideStep, done: readonly string[], auto: AutoState): boolean {
  return done.includes(step.id) || (step.auto !== undefined && auto[step.auto]);
}

export function countDone(done: readonly string[], auto: AutoState): number {
  return STEPS.filter((s) => isDone(s, done, auto)).length;
}
