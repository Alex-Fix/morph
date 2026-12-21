import { describe, expect, it } from "vitest";
import { buildSuggestions, escapeXml, MAX_SUGGESTIONS, parseInput, rankTools, scoreTool } from "../src/omnibox.ts";
import { TOOLS } from "../src/tools.ts";

const t = (key: string) => key;
const ids = (term: string) => rankTools(term, TOOLS).map((tool) => tool.id);

describe("ranking", () => {
  it("puts an exact id first, then an exact alias, then a name prefix", () => {
    expect(ids("json")[0]).toBe("json");
    expect(ids("jwt")[0]).toBe("hash");
    expect(ids("b64")[0]).toBe("hash");
    expect(ids("backg")[0]).toBe("bgremove");
  });

  it("is case-insensitive and limited to five", () => {
    expect(ids("JSON")[0]).toBe("json");
    expect(rankTools("o", TOOLS)).toHaveLength(MAX_SUGGESTIONS);
  });

  it("finds a word inside a name and returns nothing for no match", () => {
    expect(ids("converter")).toContain("image");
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
    // "for" starts the name "Formatters", but with text after it only an exact id or alias names a tool.
    expect(parseInput("for the win", TOOLS)).toEqual({ tool: undefined, text: "for the win" });
    expect(parseInput("conv hello", TOOLS)).toEqual({ tool: undefined, text: "conv hello" });
    // A word on its own that is a prefix of a name still opens that tool (the person typed the start of its name).
    expect(parseInput("backg", TOOLS)).toMatchObject({ tool: { id: "bgremove" }, text: "" });
    // An id inside a name is not enough.
    expect(parseInput("remover", TOOLS)).toEqual({ tool: undefined, text: "remover" });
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
    expect(rows[0]?.description).toContain("<match>Background remover</match>");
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
