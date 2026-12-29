import { describe, expect, it } from "vitest";
import { searchWords, SEARCH_WORDS, UNIT_WORDS, unitWords } from "../search-words.mjs";
import { createFinder, rowContent } from "../src/finder.ts";
import { buildSuggestions, describeEnter } from "../src/omnibox.ts";
import { TOOLS } from "../src/tools.ts";
import { createUnitAnswers } from "../src/units.ts";
import { message } from "./helpers.ts";

const [search, units] = await Promise.all([searchWords(), unitWords()]);
const LANGUAGES = ["en", "de", "es", "fr", "it", "pl", "pt", "tr", "uk"];
/** `chrome.i18n.getMessage` with the messages of the build. */
const built = (lang: string) => (key: string) => {
  if (key === UNIT_WORDS) return units[lang] ?? "";
  return key === SEARCH_WORDS ? (search[lang] ?? "") : message(lang)(key);
};
const answers = new Map(LANGUAGES.map((lang) => [lang, createUnitAnswers(built(lang))]));
const answer = (query: string, lang = "en") => answers.get(lang)?.(query);

describe("the generated unit words (#319)", () => {
  it("exist for every language, with the language that numbers are read in, and no $", () => {
    expect(Object.keys(units).sort()).toEqual([...LANGUAGES].sort());
    for (const lang of LANGUAGES) {
      expect(JSON.parse(units[lang] ?? ""), lang).toMatchObject({ lang });
      expect(units[lang], lang).not.toContain("$");
    }
    expect(units.en).toBe('{"lang":"en","texts":{}}');
  });
});

describe("unit answers (#319)", () => {
  // Cases of the website's own test (web core/units/conversion.spec.ts).
  it.each([
    ["en", "10 km in miles", "10 km = 6.213711922 mi", "length 10 km mi"],
    ["en", "10 km", "10 km = 6.213711922 mi", "length 10 km mi"],
    ["en", "72 °F", "72 °F = 22.22222222 °C", "temp 72 F C"],
    ["en", "2 cups in ml", "2 Cups (US) = 473.176473 mL", "volume 2 cup ml"],
    ["en", "-300 °C in F", "-300 °C: That is below absolute zero.", "temp -300 C F"],
    ["de", "10 km in Meilen", "10 km = 6.213711922 mi", "length 10 km mi"],
    ["de", "2 Wochen in Tage", "2 Wochen = 14 Tage", "time 2 wk d"],
    ["de", "20 Grad in Fahrenheit", "20 °C = 68 °F", "temp 20 C F"],
    ["es", "10 kilómetros en millas", "10 km = 6.213711922 mi", "length 10 km mi"],
    ["fr", "10 kilomètres en miles", "10 km = 6.213711922 mi", "length 10 km mi"],
    ["it", "10 km in miglia", "10 km = 6.213711922 mi", "length 10 km mi"],
    ["pl", "5 cali na cm", "5 in = 12.7 cm", "length 5 in cm"],
    ["pt", "10 km em milhas", "10 km = 6.213711922 mi", "length 10 km mi"],
    ["tr", "10 İNÇ KAÇ CM", "10 in = 25.4 cm", "length 10 in cm"],
    ["uk", "10 км у милях", "10 km = 6.213711922 mi", "length 10 km mi"],
    ["uk", "20 °С в °F", "20 °C = 68 °F", "temp 20 C F"],
  ])("%s: %s", (lang, query, text, handover) => {
    expect(answer(query, lang)).toEqual({ text, handover });
  });

  it("reads numbers by the language, and English words everywhere", () => {
    for (const lang of LANGUAGES) {
      const thousand = ["de", "es", "it", "pt", "tr"].includes(lang);
      expect(answer("1.000 km", lang)?.handover, lang).toBe(`length ${thousand ? "1000" : "1"} km mi`);
      expect(answer("10 miles to km", lang)?.handover, lang).toBe("length 10 mi km");
      const below = answer("-300 C in F", lang)?.text;
      expect(below, lang).toMatch(/^-300 °C: ./);
      if (lang !== "en") expect(below, lang).not.toContain("absolute zero");
    }
  });

  it("does without the build's words, in English", () => {
    expect(createUnitAnswers(message("en"))("10 km")?.text).toBe("10 km = 6.213711922 mi");
  });

  it("gives nothing for what is no amount with a unit", () => {
    for (const query of ["2fa", "3d", "4k", "7z", "3gp to mp4", "mp3 to wav", "10", "km", "10 apples", "10 km in kg"])
      for (const lang of LANGUAGES) expect(answer(query, lang), `${lang} ${query}`).toBeUndefined();
  });
});

describe("the answer's row", () => {
  const finder = createFinder(built("en"));
  const t = (key: string) => key;

  it("stands first, and is what Enter does", () => {
    for (const query of ["10 km to miles", " 10 km "]) {
      expect(finder.rows(query, 5).map(rowContent)[0], query).toBe("answer");
      expect(finder.target(query), query).toMatchObject({ kind: "answer", answer: { handover: "length 10 km mi" } });
    }
    expect(describeEnter("10 km to miles", finder, t)).toBe(
      "<match>10 km = 6.213711922 mi</match> <dim>· Unit converter</dim>",
    );
    expect(describeEnter("10 km", createFinder(built("de")), t)).toContain("Einheiten");
  });

  it("has only the converter below it: the address bar draws its first row again only when another one follows", () => {
    for (const [lang, query] of [
      ["en", "10 km"],
      ["en", "5 kg"],
      ["en", "10 km to miles"],
      ["en", "-300 °C in F"],
      ["uk", "10 км в милі"],
    ] as const) {
      const local = createFinder(built(lang));
      expect(local.target(query).kind, query).toBe("answer");
      expect(buildSuggestions(query, local, [], TOOLS, t).map((row) => row.content)).toEqual(["utils"]);
      expect(local.rows(query, 8).map(rowContent), query).toEqual(["answer", "utils"]);
    }
  });

  it("leaves tool names, tokens, and long or pasted text alone", () => {
    expect(finder.rows("2fa", 5).map(rowContent)).not.toContain("answer");
    expect(finder.target("2fa").kind).toBe("tool");
    expect(finder.target("jwt 10 km")).toMatchObject({ kind: "tool", text: "10 km" });
    expect(finder.target("10 km\nin miles").kind).toBe("text");
    expect(finder.target(`10 km ${" ".repeat(100)}in miles`).kind).toBe("text");
  });
});

describe("the address-bar examples of the welcome page (#317)", () => {
  it.each(LANGUAGES)("%s: work as shown", (lang) => {
    const t = built(lang);
    expect(createFinder(t).rows(t("welcomeExampleJob"), 1).map(rowContent)).toEqual(["job:pdf-merge"]);
    expect(answer(t("welcomeExampleUnits"), lang)?.handover).toBe("length 10 km mi");
  });
});
