import { describe, expect, it } from "vitest";
import { buildSuggestions, escapeXml, MAX_SUGGESTIONS, parseInput, rankTools, scoreTool } from "../src/omnibox.ts";
import { TOOLS } from "../src/tools.ts";

const t = (key: string) => key;
const ids = (term: string) => rankTools(term, TOOLS).map((tool) => tool.id);

describe("ranking", () => {
  it("puts an exact id first, then an exact alias, then the start of an id or alias, then of a name", () => {
    expect(ids("json")[0]).toBe("json");
    expect(ids("jwt")[0]).toBe("hash");
    expect(ids("b64")[0]).toBe("hash");
    expect(ids("backg")[0]).toBe("bgremove");
    expect(ids("edit")[0]).toBe("csv");
    expect(ids("comp").slice(0, 2)).toEqual(["photo", "text"]);
  });

  it("is case-insensitive and limited to five", () => {
    expect(ids("JSON")[0]).toBe("json");
    expect(rankTools("o", TOOLS)).toHaveLength(MAX_SUGGESTIONS);
  });

  it("finds a word inside a name and returns nothing for no match", () => {
    expect(ids("converter")).toContain("utils");
    expect(ids("zzzzqqq")).toEqual([]);
    expect(ids("   ")).toEqual([]);
  });

  it("keeps the registry order between equal scores", () => {
    const ranked = rankTools("convert", TOOLS, TOOLS.length);
    for (let i = 1; i < ranked.length; i++) {
      const [prev, next] = [ranked[i - 1], ranked[i]];
      if (prev === undefined || next === undefined) continue;
      const [a, b] = [scoreTool(prev, "convert"), scoreTool(next, "convert")];
      expect(a).toBeGreaterThanOrEqual(b);
      if (a === b) expect(TOOLS.indexOf(prev)).toBeLessThan(TOOLS.indexOf(next));
    }
  });
});

describe("input", () => {
  it("splits the tool word from the text after it", () => {
    expect(parseInput("jwt eyJ.abc.def", TOOLS)).toMatchObject({ tool: { id: "hash" }, text: "eyJ.abc.def" });
    expect(parseInput("json", TOOLS)).toMatchObject({ tool: { id: "json" }, text: "" });
    expect(parseInput("  json   ", TOOLS)).toMatchObject({ tool: { id: "json" }, text: "" });
  });
  it("keeps the line breaks of the text", () => {
    expect(parseInput("text a\nb", TOOLS)).toMatchObject({ tool: { id: "text" }, text: "a\nb" });
  });
  it("does not take a loose first word for a tool", () => {
    // "for" starts the id "format", but with text after it only an exact id or alias names a tool.
    expect(parseInput("for the win", TOOLS)).toEqual({ tool: undefined, text: "for the win" });
    expect(parseInput("conv hello", TOOLS)).toEqual({ tool: undefined, text: "conv hello" });
    // A word on its own that starts an id or an alias opens that tool.
    expect(parseInput("backg", TOOLS)).toMatchObject({ tool: { id: "bgremove" }, text: "" });
    // A word inside a name is not enough.
    expect(parseInput("database", TOOLS)).toEqual({ tool: undefined, text: "database" });
  });
  it("takes the start of a name for a suggestion only, because names are phrases", () => {
    // They start "Edit a CSV file", "Make a QR code" and "Fix or convert subtitles".
    for (const word of ["edit", "make", "fix"]) {
      expect(parseInput(word, TOOLS), word).toEqual({ tool: undefined, text: word });
      expect(buildSuggestions(word, TOOLS, [], t).length, word).toBeGreaterThan(0);
    }
  });
  it("opens the expected tool for a word that fits several tools, whatever the order of the list", () => {
    // Exact aliases of two tools are decided by list order, so SQLite and Color have "sql" and "hex" to themselves.
    const words = {
      sql: "sqlite",
      hex: "color",
      jwt: "hash",
      cron: "time",
      csv: "csv",
      csharp: "csharp",
      diff: "text",
    };
    for (const [word, id] of Object.entries(words)) expect(parseInput(word, TOOLS).tool?.id, word).toBe(id);
    expect(ids("sql")).toContain("format");
    expect(ids("hex")).toContain("encode");
  });
  it("still opens the tools by the nouns of their earlier names", () => {
    const nouns = {
      toolkit: "photo",
      remover: "bgremove",
      optimizer: "svg",
      document: "docs",
      spreadsheet: "sheet",
      archives: "archive",
      formatters: "format",
      utilities: "utils",
    };
    for (const [word, id] of Object.entries(nouns)) expect(parseInput(word, TOOLS).tool?.id, word).toBe(id);
  });
  it("treats unknown words as text for the picker", () => {
    expect(parseInput("zzzz hello there", TOOLS)).toEqual({ tool: undefined, text: "zzzz hello there" });
    expect(parseInput("", TOOLS)).toEqual({ tool: undefined, text: "" });
  });
});

describe("suggestions", () => {
  it("lists recent tools for an empty input and skips ids that no longer exist", () => {
    const rows = buildSuggestions("", TOOLS, ["bgremove", "gone-tool", "hash"], t);
    expect(rows.map((r) => r.content)).toEqual(["bgremove", "hash"]);
    expect(rows[0]?.description).toContain("<match>Remove background</match>");
  });

  it("returns the tool id as content, with the text after it", () => {
    const rows = buildSuggestions("jwt eyJ.x.y", TOOLS, [], t);
    expect(rows[0]?.content).toBe("hash eyJ.x.y");
    expect(rows[0]?.description).toContain("omniboxWithText");
    expect(buildSuggestions("json", TOOLS, [], t)[0]?.content).toBe("json");
  });

  it("escapes markup in names", () => {
    expect(escapeXml(`<a & "b" 'c'>`)).toBe("&lt;a &amp; &quot;b&quot; &apos;c&apos;&gt;");
    const rows = buildSuggestions("hash", TOOLS, [], t);
    expect(rows[0]?.description).toContain("Hash, Base64 &amp; JWT");
  });
});
