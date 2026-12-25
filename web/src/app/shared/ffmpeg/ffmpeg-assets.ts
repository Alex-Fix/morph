/**
 * Versions of @ffmpeg/core and @ffmpeg/ffmpeg (core-lib) served from /ffmpeg/<version>/. The folder name changes with the version, so a browser or
 * service worker can never mix an old cached core with a new worker. Keep in sync with angular.json (assets output)
 * and package.json; `npm run check:assets` (run in CI) verifies all three.
 */
export const FFMPEG_CORE_VERSION = '0.12.10-0.12.15';
/** The folder of ffmpeg's own worker script (see core/tool-runner/worker-revision.ts for the number). */
export const FFMPEG_WORKER_FOLDER = 'worker-2';
/** Licence texts and the way to the source of FFmpeg, served next to it. */
export const FFMPEG_NOTICE_URL = `/ffmpeg/${FFMPEG_CORE_VERSION}/NOTICE.txt`;

/** The full address of the engine's folder. */
export const ffmpegBaseUrl = (): string => new URL(`ffmpeg/${FFMPEG_CORE_VERSION}/`, document.baseURI).href;
