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
<<<<<<< HEAD
export const GUIDE_TITLE = 'Guide | Morph';
export const GUIDE_DESCRIPTION = 'A short hands-on tour of Morph: find a tool, convert a file, pin favorites, use it offline, install it and see what is shared.';
=======
>>>>>>> origin/main
const TAIL = ' Runs in your browser; nothing is uploaded.';

export const seoTitle = (name: string): string => `${name} online, free and private | ${SITE_NAME}`;
export const seoDescription = (description: string): string => (description.length + TAIL.length <= 160 ? description + TAIL : description);
