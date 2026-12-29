// The website's translations of the texts that its search uses (names, descriptions, search words), one JSON object per
// language for chrome.i18n: that answers at once, in the browser's language, also in a worker that just woke.
import { build } from "esbuild";
import { Buffer } from "node:buffer";
import { fileURLToPath, URL } from "node:url";

/** The message that holds them (src/finder.ts reads it). */
export const SEARCH_WORDS = "searchWords";

const core = fileURLToPath(new URL("../web/src/app/core", import.meta.url));

/** The website's search and dictionaries, bundled in memory (they import each other without file extensions). */
async function website() {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { buildIndex } from "./search/search"; export { LOADERS } from "./i18n/dictionaries";`,
      resolveDir: core,
    },
    bundle: true,
    format: "esm",
    write: false,
    logLevel: "warning",
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);
}

/** Written the same in every language, so the website's dictionaries leave them out. */
const UNTRANSLATED = new Set(["CSV ⇄ JSON", "Lorem ipsum"]);

/**
 * The texts of each dictionary for `keys`. Throws when one is missing. Extra search words may be missing: `:must` words
 * in one language, the words of a tool (`search:tool:`) only in all of them (that tool has jobs instead).
 */
export function pickTexts(dicts, keys) {
  const languages = Object.keys(dicts);
  const has = (lang, key) => Object.hasOwn(dicts[lang], key);
  const optional = (key) =>
    UNTRANSLATED.has(key) ||
    /^search:.*:must$/.test(key) ||
    (key.startsWith("search:tool:") && !languages.some((lang) => has(lang, key)));
  const missing = languages.flatMap((lang) =>
    keys.filter((key) => !has(lang, key) && !optional(key)).map((key) => `${lang}: ${key}`),
  );
  if (missing.length > 0) throw new Error(`the website has no text for ${missing.join(", ")}`);
  return Object.fromEntries(
    languages.map((lang) => [
      lang,
      Object.fromEntries(keys.filter((key) => has(lang, key)).map((key) => [key, dicts[lang][key]])),
    ]),
  );
}

/**
 * An object as a chrome.i18n message without any `$`, which starts a placeholder there. Written as a JSON escape: a
 * doubled `$$` is not enough, because Chrome refuses the whole extension for "$$NAME$$" (checked in Chrome 159).
 */
export const toMessage = (texts) => JSON.stringify(texts).replaceAll("$", "\\u0024");

/** `{ de: "<message>", ... }`. English is the search's own language, so its object is empty; the message must exist. */
export async function searchWords() {
  const { buildIndex, LOADERS } = await website();
  const keys = new Set();
  // The search asks for every text it takes words from.
  buildIndex((key) => {
    keys.add(key);
    return key;
  });
  const dicts = {};
  for (const [lang, load] of Object.entries(LOADERS)) if (load !== undefined) dicts[lang] = await load();
  const texts = { en: {}, ...pickTexts(dicts, [...keys]) };
  return Object.fromEntries(Object.entries(texts).map(([lang, own]) => [lang, toMessage(own)]));
}
