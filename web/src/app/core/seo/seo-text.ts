/**
 * The wording used for page titles and descriptions. The build script (scripts/seo-lib.mjs) writes the same
 * text into the static HTML files; seo.spec.ts fails if the two ever differ.
 */
export const SITE_NAME = 'Morph';
export const HOME_TITLE = 'Morph: private tools for files, PDFs, images and code';
export const HOME_DESCRIPTION = 'Private browser tools: convert images, video and PDFs, format JSON, hash, QR and more. Everything runs on your device.';
export const PRIVACY_TITLE = 'Privacy | Morph';
export const PRIVACY_DESCRIPTION = 'Morph processes files on your device and never uploads them. See exactly what anonymous statistics are shared and how to switch them off.';
export const FEEDBACK_TITLE = 'Feedback | Morph';
export const FEEDBACK_DESCRIPTION = 'Report a bug or ask for a new tool or feature in Morph. Your message is stored on our server; no files or tool inputs are attached.';
export const OFFLINE_TITLE = 'Offline use | Morph';
export const OFFLINE_DESCRIPTION = 'Use Morph without a connection: save every tool on this device, see what is stored and clear it. Nothing leaves your device.';
export const GUIDE_TITLE = 'Guide | Morph';
export const LICENCES_TITLE = 'Licences | Morph';
export const LICENCES_DESCRIPTION = 'The software, models and fonts that Morph uses, with the licence, the licence text and the source code of each part.';
export const SHORTCUTS_TITLE = 'Keyboard shortcuts | Morph';
export const SHORTCUTS_DESCRIPTION = 'Every keyboard shortcut in Morph: quick open with Ctrl+K, closing dialogs, the tour, the Markdown editor and the CSV editor.';
export const GUIDE_DESCRIPTION = 'A short hands-on tour of Morph: find a tool, convert a file, pin favorites, use it offline, install it and see what is shared.';
const TAIL = ' Runs in your browser; nothing is uploaded.';

export const seoTitle = (name: string): string => `${name} online, free and private | ${SITE_NAME}`;
export const seoDescription = (description: string): string => (description.length + TAIL.length <= 160 ? description + TAIL : description);
