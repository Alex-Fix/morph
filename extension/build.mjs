// Bundles each extension entry point with esbuild and copies the static files into dist/ ("Load unpacked" target).
//   node build.mjs                  development build: fixed `key` (stable id), also accepts a local Morph, test hook
//   node build.mjs --store          Chrome Web Store build: no `key` (the store assigns the id), production Morph only
//   MORPH_ORIGIN=http://127.0.0.1:4200 node build.mjs   development build that opens (and trusts) that Morph
import { context, build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import process from "node:process";
import { buildManifest } from "./src/manifest.ts";
import { MORPH_ORIGIN } from "./src/origins.ts";
import { SEARCH_WORDS, searchWords, UNIT_WORDS, unitWords } from "./search-words.mjs";

const watch = process.argv.includes("--watch");
const store = process.argv.includes("--store");
const origin = store ? MORPH_ORIGIN : (process.env["MORPH_ORIGIN"] ?? MORPH_ORIGIN);
if (!/^https?:\/\/[^/\s]+$/.test(origin)) throw new Error(`MORPH_ORIGIN must be an origin, got ${origin}`);
if (store && origin !== MORPH_ORIGIN) throw new Error("the store build always opens the production Morph");

const { version } = JSON.parse(await readFile("package.json", "utf8"));

const options = {
  entryPoints: {
    background: "src/background/index.ts",
    popup: "src/popup/popup.ts",
    options: "src/options/options.ts",
    welcome: "src/welcome/welcome.ts",
  },
  outdir: "dist",
  bundle: true,
  format: "esm",
  target: "chrome116",
  sourcemap: !store,
  // The store build folds `__DEV__` and drops the branches behind it (test hook, local Morph origin) without renaming
  // or squeezing anything else, so the bundle stays readable for review.
  minifySyntax: store,
  logLevel: "info",
  define: { __DEV__: String(!store), __MORPH_ORIGIN__: JSON.stringify(origin) },
};

await rm("dist", { recursive: true, force: true });
await mkdir("dist/icons", { recursive: true });
await writeFile("dist/manifest.json", JSON.stringify(buildManifest(version, { store, origin }), null, 2) + "\n");
for (const file of ["popup", "options", "welcome"]
  .flatMap((p) => [`${p}/${p}.html`, `${p}/${p}.css`])
  .concat("ui.css")) {
  await cp(`src/${file}`, `dist/${file.split("/").at(-1)}`);
}
// Translated manifest strings, menu titles and page text for chrome.i18n.
await cp("src/_locales", "dist/_locales", { recursive: true });
// The words of the search and of the units in each language, from the website's dictionaries (fails when one is missing or a language is new).
const units = await unitWords();
for (const [lang, message] of Object.entries(await searchWords())) {
  const file = `dist/_locales/${lang}/messages.json`;
  const messages = JSON.parse(await readFile(file, "utf8"));
  const added = { [SEARCH_WORDS]: { message }, [UNIT_WORDS]: { message: units[lang] } };
  await writeFile(file, JSON.stringify({ ...messages, ...added }, null, 2) + "\n");
}
for (const size of [16, 32, 48, 128]) await cp(`icons/icon-${String(size)}.png`, `dist/icons/icon-${String(size)}.png`);

if (watch) await (await context(options)).watch();
else await build(options);
