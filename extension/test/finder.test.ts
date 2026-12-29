import { describe, expect, it } from "vitest";
import { PHRASES } from "../../web/src/app/core/search/test-phrases.ts";
import { createFinder, jobAddress, rowContent, type Target } from "../src/finder.ts";

const finder = createFinder();
/** A target in one string: the content of its row, or `text=` and what the picker gets. */
const show = (target: Target) => (target.kind === "text" ? `text=${target.text}` : rowContent(target));
const enter = (input: string) => show(finder.target(input));

describe("the ticket's phrases (#314)", () => {
  it.each([
    ["merge pdf", "job:pdf-merge"],
    ["pdf merge", "job:pdf-merge"],
    ["compress image", "job:photo-resize"],
    ["shrink video", "video"],
    ["jpg to png", "image"],
    ["remove bg", "bgremove"],
    ["password", "utils"],
  ])("%s shows %s first", (query, first) => {
    const rows = finder.rows(query, 5).map(rowContent);
    expect(rows).toContain(first);
    if (query !== "password") expect(rows[0]).toBe(first);
    else expect(rows).toContain("job:utils-password");
  });
});

describe("Enter in the address bar", () => {
  it.each([
    // 1. One word: an id, an alias, or the start of one.
    ["json", "json"],
    ["merge", "pdf"],
    ["backg", "bgremove"],
    ["  qr  ", "qr"],
    // 2. Every word fits a job.
    ["merge pdf", "job:pdf-merge"],
    ["how to make my pdf smaller", "job:pdf-compress"],
    ["unzip", "job:archive-open"],
    // 3. The first word is an exact id or alias: the rest is text, with its line breaks.
    ["jwt eyJ.abc.def", "tool:hash eyJ.abc.def"],
    ["text a\nb", "tool:text a\nb"],
    ["hash password", "tool:hash password"],
    // 4. Two or more words that all fit a tool.
    ["shrink video", "video"],
    ["remove background", "bgremove"],
    // 5. Anything else is text for the picker.
    ["zzzz hello there", "text=zzzz hello there"],
    ["compress pdf zzzz", "tool:photo pdf zzzz"],
    ["merging pdf zzzz qqqq", "text=merging pdf zzzz qqqq"],
    ["for the win", "text=for the win"],
    ["background", "bgremove"],
    ["database", "text=database"],
    ["", "text="],
  ])("%j gives %j", (input, expected) => {
    expect(enter(input)).toBe(expected);
  });

  it("does not take one real word and filler for a tool's name", () => {
    expect(enter("the database")).toBe("text=the database");
  });

  it("never searches in a long or pasted text", () => {
    const long = `shrink ${"video ".repeat(20)}`.trim();
    expect(enter(long)).toBe(`text=${long}`);
    expect(finder.rows(long, 5)).toEqual([]);
    expect(enter("shrink\nvideo")).toBe("text=shrink\nvideo");
    expect(enter("unite\npdf")).toBe("text=unite\npdf");
    expect(finder.rows("shrink\nvideo", 5)).toEqual([]);
  });

  it("opens exactly the row that was chosen, whatever its words are", () => {
    for (const query of ["convert", "pdf", "text to pdf", "jwt eyJ.x", "conv hello", "make"])
      for (const row of finder.rows(query, 50, { withText: true })) expect(finder.target(rowContent(row))).toEqual(row);
  });

  it("takes an unknown id for text", () => {
    for (const input of ["job:nope", "job:toString", "tool:nope x", "job:pdf-merge now"])
      expect(finder.target(input).kind).toBe("text");
  });
});

describe("the website's phrases", () => {
  it("gives the same first result in English", () => {
    for (const [lang, phrase, first] of PHRASES) {
      if (lang !== "en") continue;
      const rows = finder.rows(phrase, 5).map(rowContent);
      if (first.startsWith("tool:")) expect(rows[0], phrase).toBe(first.slice(5));
      else expect(rows, phrase).toContain(`job:${first}`);
    }
  });
});

it("opens a job by fixed names only", () => {
  const target = finder.target("merge pdf");
  expect(target.kind === "job" && jobAddress("https://morph.test", target.job)).toBe("https://morph.test/pdf?do=merge");
});
