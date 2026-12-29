import { readFileSync } from "node:fs";

export const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
export const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]);
export const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');

export function toBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

/** `chrome.i18n.getMessage` in one of the shipped languages, for messages without placeholders. */
export function message(lang: string): (key: string) => string {
  const url = new URL(`../src/_locales/${lang}/messages.json`, import.meta.url);
  const messages = JSON.parse(readFileSync(url, "utf8")) as Record<string, { message: string } | undefined>;
  return (key) => messages[key]?.message ?? "";
}
