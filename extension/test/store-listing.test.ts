// The store texts (store/): every language present, the summary equal to the package, menu names as the user sees them,
// and the dashboard answers in step with the permission list.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "../src/permissions.ts";

const LANGUAGES = ["de", "en", "es", "fr", "it", "pl", "pt", "tr", "uk"];
const store = new URL("../store/", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, store), "utf8");

/** The blocks of a store file: "=== Title ===" and the text up to the next title. */
function blocks(file: string): Map<string, string> {
  const parts = read(file).split(/^=== (.+) ===$/m);
  const out = new Map<string, string>();
  for (let i = 1; i < parts.length; i += 2) out.set(parts[i] ?? "", (parts[i + 1] ?? "").trim());
  return out;
}

const messages = (lang: string) =>
  JSON.parse(readFileSync(new URL(`../src/_locales/${lang}/messages.json`, import.meta.url), "utf8")) as Record<
    string,
    { message: string }
  >;

describe("store listing", () => {
  it("exists in the nine languages", () => {
    const found = readdirSync(store).flatMap((f) => /^listing\.(\w+)\.txt$/.exec(f)?.[1] ?? []);
    expect(found.sort()).toEqual(LANGUAGES);
  });

  it.each(LANGUAGES)("%s matches the package and names the real menu entries and shortcuts", (lang) => {
    const listing = [...blocks(`listing.${lang}.txt`)];
    expect(listing).toHaveLength(3);
    const [name, summary, description] = listing.map(([, text]) => text);
    const locale = messages(lang);
    expect(name).toBe(locale.extName?.message);
    expect(summary).toBe(locale.extDescription?.message);
    expect(description?.length).toBeGreaterThan(1000);
    expect(description?.length).toBeLessThanOrEqual(16_000);
    for (const key of ["menuQrPage", "menuQrLink"]) expect(description).toContain(locale[key]?.message);
    expect(description).toContain("Alt+M");
    expect(description).toContain("morph.alexfix.dev/privacy");
  });

  it("German uses Sie", () => {
    expect(read("listing.de.txt")).not.toMatch(/\b(?:du|dich|dir|dein\w*)\b/i);
  });
});

describe("store dashboard answers", () => {
  const dashboard = blocks("dashboard.en.txt");

  it("justifies every permission of the manifest", () => {
    for (const permission of PERMISSIONS) expect(dashboard.has(permission), permission).toBe(true);
    expect(dashboard.has("Host permission")).toBe(true);
  });

  it("keeps each block within the length of a dashboard field", () => {
    for (const [title, text] of dashboard) {
      expect(text, title).not.toBe("");
      expect(text.length, title).toBeLessThanOrEqual(title === "Test instructions" ? 500 : 1000);
    }
  });
});
