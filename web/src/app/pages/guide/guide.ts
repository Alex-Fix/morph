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
  { id: 'find', title: 'Find a tool', body: 'The home page starts with a search box. Type what you want to do, for example "sign a pdf", "shrink photo" or "json", and press Enter to open the first result. Links above the tools open the right tab, and small typing mistakes are fine. An amount such as "10 km in miles" shows the answer right away. Or choose a file to see what you can do with it. All tools are listed below. On a phone, the Menu at the top has the same search.', link: { to: '/', label: 'Open the tool list' } },
  { id: 'quick', title: 'Jump with the keyboard', body: 'Press Ctrl+K (⌘K on a Mac) anywhere to open quick open: type what you want to do or the name of a tool, use the arrow keys and press Enter. Before you type, it shows your recent actions and tools and “Open a file”. You can also drop or paste a file there, or paste text such as JSON or a link, and choose what to do with it. Results from JSON, YAML, Encode and Hash have a “Send to…” menu that passes the text to the next tool, in memory only.' },
  { id: 'convert', title: 'Convert a file', body: 'Choose or drop a file and pick what to turn it into. It never leaves your device, so even large or private files are fine. Try it with a photo in “Convert an image”: you can drop it anywhere on that page.', link: { to: '/image', label: 'Open “Convert an image”' } },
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
  { id: 'shrink-photo', title: 'Shrink a photo for e-mail', steps: ['Choose the photo and open the Resize & compress tab.', 'Set the width to about 1600 and leave the height empty. Pick JPEG and a quality around 75%.', 'Check the new size, then download the photo.'], link: { to: '/photo', label: 'Open “Resize a photo”' } },
  { id: 'remove-location', title: 'Remove the location from a photo', steps: ['Choose the photo and pick the Remove metadata tool.', 'Read what the photo hides, such as where and with what it was taken.', 'Select Remove metadata, then download the clean copy and share that one instead.'], link: { to: '/photo', label: 'Open “Resize a photo”' } },
  { id: 'merge-pdfs', title: 'Merge PDFs into one', steps: ['Pick Merge and choose the PDF files, or drop them anywhere on the page.', 'Move the files up or down until they are in the order you want.', 'Select Merge PDFs and download the result.'], link: { to: '/pdf', label: 'Open PDF tools' } },
  { id: 'small-gif', title: 'Make a GIF much smaller', steps: ['Choose the GIF in “Convert a video”.', 'Pick MP4 or WebM. A short video is often many times smaller than the same GIF.', 'Convert it, watch the preview and download it.'], link: { to: '/video', label: 'Open “Convert a video”' } },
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

export type DeviceId = 'chrome' | 'edge' | 'android' | 'samsung' | 'ios' | 'safari-mac' | 'firefox';

export interface InstallGuide { id: DeviceId; name: string; steps: readonly string[] }

/** Short steps for each browser. The detected one is shown first. */
export const INSTALL_GUIDES: readonly InstallGuide[] = [
  { id: 'chrome', name: 'Chrome on a computer', steps: ['Open Morph in Chrome.', 'Select the install icon at the right end of the address bar, or open the ⋮ menu and choose “Cast, save and share”, then “Install page as app”.', 'Confirm with Install. Morph opens in its own window and appears in your apps.'] },
  { id: 'edge', name: 'Edge on a computer', steps: ['Open Morph in Edge.', 'Open the … menu, choose Apps, then “Install this site as an app”.', 'Confirm with Install. Morph opens in its own window.'] },
  { id: 'android', name: 'Chrome on Android', steps: ['Open Morph in Chrome.', 'Open the ⋮ menu and choose “Install app” (or “Add to Home screen”).', 'Confirm. Morph appears on your home screen like any other app.'] },
  { id: 'samsung', name: 'Samsung Internet', steps: ['Open Morph in Samsung Internet.', 'Open the menu (≡) and choose “Add page to”, then “Home screen”.', 'Confirm with Add. Morph appears on your home screen.'] },
  { id: 'ios', name: 'iPhone and iPad (Safari)', steps: ['Open Morph in Safari. Other iOS browsers can install it too from their share menu.', 'Select the Share button, scroll down and choose “Add to Home Screen”.', 'Select Add. Morph appears on your home screen.'] },
  { id: 'safari-mac', name: 'Safari on a Mac', steps: ['Open Morph in Safari 17 or newer.', 'In the menu bar choose File, then “Add to Dock”.', 'Select Add. Morph opens in its own window from the Dock.'] },
  { id: 'firefox', name: 'Firefox', steps: ['Firefox can install web apps only in some versions and on some systems. Without an install option, Morph still works in a tab, and offline once it has been opened.', 'To get an app window, open Morph in Chrome or Edge instead.', 'Firefox on Android can add it with the ⋮ menu, then “Install”.'] },
];

/** Which browser instructions to show first. `touchPoints` tells an iPad (which reports as a Mac) from a Mac. */
export function detectDevice(ua: string, touchPoints = 0): DeviceId | null {
  if (!ua || /OPR\/|Opera|Vivaldi/.test(ua)) return null; // no matching section: show none as "yours"
  if (/Firefox/.test(ua) && !/iPhone|iPad|iPod/.test(ua)) return 'firefox';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'ios';
  if (/SamsungBrowser/.test(ua)) return 'samsung';
  if (/Android/.test(ua)) return 'android';
  if (/Edg\//.test(ua)) return 'edge';
  if (/Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium/.test(ua)) return 'safari-mac';
  return /Chrome|Chromium/.test(ua) ? 'chrome' : null;
}

export const INSTALL_EXTRAS = {
  update: 'Updating: Morph updates itself. When a new version has been saved you get it the next time you open the app or reload.',
  offline: 'Test offline use: turn on airplane mode, then open Morph. The tools you have used before still work.',
  uninstall: 'Removing it: on a computer open the app, then its ⋮ or … menu and choose Uninstall. On a phone press and hold the icon and choose Remove or Delete.',
} as const;
