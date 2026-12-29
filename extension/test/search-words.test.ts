import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PHRASES } from "../../web/src/app/core/search/test-phrases.ts";
import { toMessage, pickTexts, SEARCH_WORDS, searchWords } from "../search-words.mjs";
import { createFinder, rowContent } from "../src/finder.ts";
import { describeEnter } from "../src/omnibox.ts";
import { message } from "./helpers.ts";

const words = await searchWords();
const LANGUAGES = readdirSync(new URL("../src/_locales/", import.meta.url)).sort();

const finderFor = (lang: string) =>
  createFinder((key) => (key === SEARCH_WORDS ? (words[lang] ?? "") : message(lang)(key)));
const enter = (lang: string, input: string) => {
  const target = finderFor(lang).target(input);
  return target.kind === "text" ? "text" : rowContent(target);
};

describe("the generated messages", () => {
  it("exist for every language of the extension, empty for English", () => {
    expect(Object.keys(words).sort()).toEqual(LANGUAGES);
    // English is also what the browser falls back to for a language Morph does not have.
    expect(words.en).toBe("{}");
    for (const lang of LANGUAGES) expect(() => JSON.parse(words[lang] ?? "") as unknown, lang).not.toThrow();
  });

  it("have no $, which chrome.i18n would take for a placeholder, and lose nothing", () => {
    const texts = { "$1 $$ $NAME$": 'a "$" \\$ b' };
    expect(toMessage(texts)).not.toContain("$");
    expect(JSON.parse(toMessage(texts))).toEqual(texts);
    for (const lang of LANGUAGES) expect(words[lang], lang).not.toContain("$");
  });

  it("fail the build when the website lacks a text", () => {
    const both = { de: { a: "x", "search:tool:qr": "y" }, pl: { a: "x" } };
    expect(() => pickTexts(both, ["a", "b"])).toThrow("de: b, pl: b");
    expect(() => pickTexts(both, ["search:tool:qr"])).toThrow("pl: search:tool:qr");
    expect(pickTexts(both, ["a", "search:tool:pdf", "search:x:must"])).toEqual({ de: { a: "x" }, pl: { a: "x" } });
  });
});

describe("search in nine languages (#316)", () => {
  it.each(LANGUAGES)("finds the website's phrases in %s", (lang) => {
    const finder = finderFor(lang);
    const phrases = PHRASES.filter(([l]) => l === lang);
    expect(phrases.length).toBeGreaterThan(20);
    for (const [, phrase, first] of phrases) {
      const [top] = finder.rows(phrase, 8).filter((row) => row.kind !== "action");
      const rows = finder.rows(phrase, 8).map(rowContent);
      if (first.startsWith("tool:")) expect(top && rowContent(top), phrase).toBe(first.slice(5));
      else expect(rows, phrase).toContain(`job:${first}`);
    }
  });

  it("opens with Enter what the website shows first, for all but a few phrases", () => {
    const finders = new Map(LANGUAGES.map((lang) => [lang, finderFor(lang)]));
    const others = PHRASES.filter(([lang, phrase, first]) => {
      const target = finders.get(lang)?.target(phrase);
      const opened = target === undefined || target.kind === "text" ? "text" : rowContent(target);
      return opened !== (first.startsWith("tool:") ? first.slice(5) : `job:${first}`);
    }).map(([lang, phrase]) => `${lang}: ${phrase}`);
    expect(PHRASES.length).toBeGreaterThanOrEqual(490);
    // 11 of 490 on 2026-12-29 (52 while the text after a tool's name came before the tool that all words fit): mostly
    // phrases where a word is unknown, which go to Morph's picker. A little room for new phrases of the website.
    expect(others.length, others.join("\n")).toBeLessThanOrEqual(15);
  });

  it("does not open a job for a word that several share", () => {
    expect(enter("de", "seite")).toBe("text");
    expect(enter("fr", "page")).toBe("text");
    for (const lang of LANGUAGES) expect(enter(lang, "unzip"), lang).toBe("job:archive-open");
  });

  it("finds the ticket's words", () => {
    const rows = (lang: string, query: string) => finderFor(lang).rows(query, 5).map(rowContent);
    expect(rows("uk", "компрес")).toContain("job:pdf-compress");
    expect(rows("pl", "zdjęcie")).toContain("photo");
    // English words work everywhere.
    for (const lang of LANGUAGES) expect(enter(lang, "merge pdf"), lang).toBe("job:pdf-merge");
  });

  // The two examples of the address bar's hint, as it says them.
  it.each([
    ["en", "merge pdf", "screenshot"],
    ["de", "pdf zusammenfügen", "bildschirmfoto"],
    ["es", "unir pdf", "captura de pantalla"],
    ["fr", "fusionner pdf", "capture d'écran"],
    ["it", "unire pdf", "cattura schermo"],
    ["pl", "połącz pdf", "zrzut ekranu"],
    ["pt", "juntar pdf", "captura de tela"],
    ["tr", "pdf birleştir", "ekran görüntüsü"],
    ["uk", "об'єднати pdf", "знімок екрана"],
  ])("does in %s what the hint promises", (lang, merge, screenshot) => {
    expect(message(lang)("omniboxHint")).toContain(merge);
    expect(message(lang)("omniboxHint")).toContain(screenshot);
    expect(enter(lang, merge)).toBe("job:pdf-merge");
    expect(enter(lang, screenshot)).toBe("action:capture-region");
  });

  it("does not take an everyday word for a screenshot", () => {
    for (const word of ["bild", "bilder", "bilds", "bildschirm", "aufnahme", "sicht"])
      expect(enter("de", word), word).not.toMatch(/^action:/);
    for (const lang of LANGUAGES)
      for (const word of ["cap", "sna", "scr", "vis"])
        expect(enter(lang, word), `${lang} ${word}`).not.toMatch(/^action:/);
  });

  it("names jobs and tools in the browser's language", () => {
    const row = describeEnter("pdf verkleinern", finderFor("de"), message("de"));
    expect(row).toMatch(/^<match>PDF verkleinern<\/match> <dim>· PDF-Werkzeuge<\/dim>$/);
  });
});
