export interface FfmpegPart { dir: string; name: string; ref: string; repo: string; commit: string; licence: string; skippedSubmodules?: string[] }
export interface FfmpegSource { version: string; archive: { name: string; sha256: string | null; url: string | null }; parts: FfmpegPart[] }
export interface Component { id: string; name: string; package?: string; version: string; licence: string; folder: string; text: string; source: string }
export function sourceText(source: FfmpegSource): string;
export function archiveReadme(source: FfmpegSource): string;
export function bundledList(angular: string, extra: Record<string, { text: string; url: string; note?: string }>, nested: { name: string; inside: string; licence: string; text: string; url?: string; note?: string }[], notices?: Record<string, { file: string; note?: string; text: string }[]>): string;
export function bundledNames(angular: string): string[];
export function noticeFiles(files: string[]): string[];
export function noticeProblems(name: string, files: string[] | null, listed: { file: string }[]): string[];
export function checkComponents(components: Component[], version: (pkg: string) => string): string[];
export function folderProblems(files: string[], components: Component[]): string[];
export function isLiberation1(font: Uint8Array): boolean;
