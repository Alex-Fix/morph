import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface Message {
  message: string;
  placeholders?: Record<string, { content: string }>;
}

const dir = new URL("../src/_locales/", import.meta.url);
const LANGUAGES = ["de", "en", "es", "fr", "it", "pl", "pt", "tr", "uk"];
const load = (lang: string) =>
  JSON.parse(readFileSync(new URL(`${lang}/messages.json`, dir), "utf8")) as Record<string, Message>;
const en = load("en");
const used = (text: string) => [...text.matchAll(/\$([A-Z_]+)\$/g)].map((m) => m[1] ?? "").sort();

// German addresses the reader as "Sie". Pronouns give away almost every "du" sentence; an imperative
// has none ("Wähle eine Datei"), so those are listed. Words that are also nouns ("Suche", "Teile") are not.
const DU_FORMS =
  /(?<![\p{L}\p{N}_])(du|dich|dir|dein(e|em|en|er|es|s)?|euch|euer|eure[mnrs]?|aktiviere|ändere|beginne|behalte|bearbeite|bestätige|bestimme|drücke|entferne|entscheide|erstelle|formatiere|füge|gehe|gib|halte|klicke|kopiere|korrigiere|lade|lass|lege|lies|male(?= mit)|markiere|nimm|nutze|öffne|packe|passe|platziere|probiere?|prüfe|schau|schließe|schreibe|scrolle|setze|sieh|speichere|starte|tippe|transkribiere|verdecke|vergleiche(?! und Suchen)|verschiebe|versuche?(?= (es|ein|eine|einen)\b)|benutze|ersetze|fülle|führe|installiere|leg|lösche|schick|sende|stelle(?= (es|sie)\b)|warte|verwende|wähle|wandle|wechsle|zeichne|ziehe?)(?![\p{L}\p{N}_])/iu;
// The unit GiB is not the imperative "Gib".
const usesDu = (text: string) => DU_FORMS.test(text.replace(/\bGiB\b/g, ""));

describe("locales", () => {
  it("has the nine Morph languages", () => {
    expect(readdirSync(dir).sort()).toEqual(LANGUAGES);
  });

  it.each(LANGUAGES)("%s has exactly the keys of en", (lang) => {
    expect(Object.keys(load(lang)).sort()).toEqual(Object.keys(en).sort());
  });

  it.each(LANGUAGES)("%s has the same placeholders as en, each used in the text", (lang) => {
    for (const [key, entry] of Object.entries(load(lang))) {
      expect(Object.keys(entry.placeholders ?? {}).sort(), `${lang}.${key}`).toEqual(
        Object.keys(en[key]?.placeholders ?? {}).sort(),
      );
      expect(used(entry.message), `${lang}.${key}`).toEqual(used(en[key]?.message ?? ""));
      for (const placeholder of Object.values(entry.placeholders ?? {})) expect(placeholder.content).toBe("$1");
    }
  });

  it.each(LANGUAGES)("%s has no empty message and no stray $ or markup", (lang) => {
    for (const [key, entry] of Object.entries(load(lang))) {
      expect(entry.message.trim(), `${lang}.${key}`).not.toBe("");
      expect(entry.message.replace(/\$[A-Z_]+\$/g, ""), `${lang}.${key}`).not.toMatch(/[$<>]/);
    }
  });

  it.each(LANGUAGES)("%s puts the tool name of a menu entry in quotation marks", (lang) => {
    expect(load(lang).menuOpenTool?.message).toMatch(/[“„«]\s?\$TOOL\$\s?[”“»]/);
  });

  it('addresses the reader as "Sie" in German', () => {
    const du = Object.entries(load("de")).filter(([, entry]) => usesDu(entry.message));
    expect(du).toEqual([]);
  });

  it("keeps the store description within Chrome's 132 characters", () => {
    for (const lang of LANGUAGES) expect(load(lang).extDescription?.message.length).toBeLessThanOrEqual(132);
    expect(en.extDescription?.message).toBe(
      "Right-click an image or selected text to open it in Morph. Private, on-device tools: nothing is uploaded.",
    );
  });

  it("covers every key the code and the pages use", () => {
    const sources = [
      "menus.ts",
      "actions.ts",
      "omnibox.ts",
      "background/index.ts",
      "popup/popup.ts",
      "popup/paste.ts",
      "options/options.ts",
      "shortcuts.ts",
      "welcome/welcome.ts",
    ]
      .map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8"))
      .concat(
        ["popup/popup.html", "options/options.html", "welcome/welcome.html"].map((f) =>
          readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8"),
        ),
      )
      .join("\n");
    const keys = new Set<string>();
    for (const m of sources.matchAll(/(?:data-i18n(?:-label|-placeholder)?="|\bt\(\s*"|title: ")([A-Za-z]+)"/g))
      keys.add(m[1] ?? "");
    for (const m of sources.matchAll(/"((?:menu|omnibox|popup|options|search|welcome)[A-Z][A-Za-z]*)"/g))
      keys.add(m[1] ?? "");
    expect(keys.size).toBeGreaterThan(40);
    for (const key of keys) expect(en, key).toHaveProperty(key);
    for (const key of ["extName", "extDescription", "actionTitle"]) expect(en).toHaveProperty(key);
  });

  it("has a translation for every English key that the code uses (no unused keys)", () => {
    const sources = [
      "menus.ts",
      "actions.ts",
      "omnibox.ts",
      "background/index.ts",
      "popup/popup.ts",
      "popup/paste.ts",
      "popup/popup.html",
      "options/options.ts",
      "options/options.html",
      "shortcuts.ts",
      "welcome/welcome.ts",
      "welcome/welcome.html",
      "manifest.ts",
    ]
      .map((f) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8"))
      .join("\n");
    for (const key of Object.keys(en)) {
      if (key === "optionsToolbarPanelHelp" || key === "optionsToolbarPopupHelp") continue;
      expect(sources, key).toContain(key);
    }
  });
});
