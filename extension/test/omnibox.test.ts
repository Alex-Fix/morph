import { describe, expect, it } from "vitest";
import { createFinder } from "../src/finder.ts";
import { message } from "./helpers.ts";
import { parseInput, rankTools, scoreTool } from "../src/names.ts";
import { buildSuggestions, describeEnter, escapeXml, MAX_SUGGESTIONS } from "../src/omnibox.ts";
import { TOOLS } from "../src/tools.ts";

const t = (key: string, sub?: string) => (sub === undefined ? key : `${key}(${sub})`);
const finder = createFinder(message("en"));
const suggest = (input: string, recent: readonly string[] = []) => buildSuggestions(input, finder, recent, TOOLS, t);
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
    expect(rankTools("o", TOOLS, MAX_SUGGESTIONS)).toHaveLength(MAX_SUGGESTIONS);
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
      expect(suggest(word).length, word).toBeGreaterThan(0);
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
    const rows = suggest("", ["bgremove", "gone-tool", "hash"]);
    expect(rows.map((r) => r.content)).toEqual(["bgremove", "hash"]);
    expect(rows[0]?.description).toContain("<match>Remove background</match>");
    expect(describeEnter("", finder, t)).toBe("omniboxHint");
  });

  it("says in the first row what Enter does, and does not repeat it below", () => {
    expect(describeEnter("merge pdf", finder, t)).toBe("<match>Merge PDFs</match> <dim>· PDF tools</dim>");
    expect(suggest("merge pdf").map((r) => r.content)).not.toContain("job:pdf-merge");
    expect(describeEnter("json", finder, t)).toBe("<match>JSON formatter</match> <dim>· /json</dim>");
    expect(suggest("json").map((r) => r.content)).not.toContain("json");
    expect(describeEnter("jwt eyJ.x.y", finder, t)).toContain("omniboxWithText");
    expect(describeEnter("zzzz <b>", finder, t)).toBe("omniboxSearch(<match>zzzz &lt;b&gt;</match>)");
  });

  it("returns fixed ids, with the text only for a tool named by the first word", () => {
    expect(suggest("jwt eyJ.x.y").map((r) => r.content)).toEqual(["tool:gen eyJ.x.y"]);
    // All words fit a job or a tool: no row hands the rest over as text.
    for (const query of ["merge pdf", "text to pdf", "convert video"])
      expect(
        suggest(query).filter((r) => r.content.startsWith("tool:")),
        query,
      ).toEqual([]);
    // Nothing else to offer: the tools the first word may mean, with everything that was typed.
    expect(suggest("conv hello")[0]?.content).toMatch(/^tool:\w+ conv hello$/);
    expect(suggest("compress a photo").some((r) => r.content === "job:photo-resize")).toBe(false);
    for (const { content } of suggest("pdf")) expect(content).toMatch(/^(job:[a-z-]+|[a-z]+)$/);
  });

  it("shows at most five rows", () => {
    expect(suggest("convert").length).toBeLessThanOrEqual(MAX_SUGGESTIONS);
  });

  it("escapes markup in names", () => {
    expect(escapeXml(`<a & "b" 'c'>`)).toBe("&lt;a &amp; &quot;b&quot; &apos;c&apos;&gt;");
    expect(describeEnter("hash", finder, t)).toContain("Hash, Base64 &amp; JWT");
  });
});
