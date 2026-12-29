// The website's translations of the texts that its search uses (names, descriptions, search words) and its unit answers,
// one JSON object per language for chrome.i18n: that answers at once, in the browser's language, also in a worker that just woke.
import { build } from "esbuild";
import { Buffer } from "node:buffer";
import { fileURLToPath, URL } from "node:url";

/** The messages that hold them (src/finder.ts and src/units.ts read them). */
export const SEARCH_WORDS = "searchWords";
export const UNIT_WORDS = "unitWords";

const core = fileURLToPath(new URL("../web/src/app/core", import.meta.url));

let loaded;
/** The website's search, units and dictionaries, bundled once in memory (they import each other without file extensions). */
const website = () => (loaded ??= load());
async function load() {
  const { outputFiles } = await build({
    stdin: {
      contents: `export { buildIndex } from "./search/search"; export { LOADERS } from "./i18n/dictionaries";
        export { answerText, unitWords } from "./units/conversion";`,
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

/** The texts that `use` asks its translate function for, in each language. English is their own language: empty. */
async function textsOf(use) {
  const { LOADERS } = await website();
  const keys = new Set();
  use((key) => {
    keys.add(key);
    return key;
  });
  const dicts = {};
  for (const [lang, load] of Object.entries(LOADERS)) if (load !== undefined) dicts[lang] = await load();
  return Object.entries({ en: {}, ...pickTexts(dicts, [...keys]) });
}

/** `{ de: "<message>", ... }` for the search, which asks for every text it takes words from. */
export async function searchWords() {
  const { buildIndex } = await website();
  return Object.fromEntries((await textsOf(buildIndex)).map(([lang, texts]) => [lang, toMessage(texts)]));
}

/** The same for the unit answers. The language goes with the texts: "1.000 km" is read by it. */
export async function unitWords() {
  const { answerText, unitWords: wordsOf } = await website();
  const texts = await textsOf((t) => {
    // Every unit that has a word, once as an answer: the ones without a symbol are written with their name.
    for (const places of wordsOf(t).units.values())
      for (const [category, id] of places) answerText({ category, amount: 1, from: id, to: id }, t);
    // The one amount without a result: below absolute zero.
    answerText({ category: "temp", amount: -300, from: "C", to: "K" }, t);
  });
  return Object.fromEntries(texts.map(([lang, own]) => [lang, toMessage({ lang, texts: own })]));
}
