import { describe, expect, it } from "vitest";
import { PHRASES } from "../../web/src/app/core/search/test-phrases.ts";
import { ACTIONS } from "../src/actions.ts";
import { createFinder, jobAddress, rowContent, type Target } from "../src/finder.ts";
import { message } from "./helpers.ts";

const LANGUAGES = ["en", "de", "es", "fr", "it", "pl", "pt", "tr", "uk"];

const finder = createFinder(message("en"));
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
    // 2. Every word fits an action, which stands before a job.
    ["screenshot", "action:capture-region"],
    ["take a screenshot", "action:capture-region"],
    ["capture visible area", "action:capture-visible"],
    ["screenshot of this page", "action:capture-visible"],
    ["qr code of this page", "action:qr-page"],
    ["screenshot to text", "job:photo-ocr"],
    // "qr code" alone is not the page action, nor is "page" a screenshot, nor can Morph capture a full page.
    ["qr code", "qr"],
    ["full page screenshot", "text=full page screenshot"],
    // 4. The first word is an exact id or alias: the rest is text, with its line breaks.
    ["jwt eyJ.abc.def", "tool:hash eyJ.abc.def"],
    ["text a\nb", "tool:text a\nb"],
    ["hash password", "tool:hash password"],
    // 3. Two or more words that all fit a tool, also when the first one names another tool.
    ["jpg to png", "image"],
    ["text to pdf", "topdf"],
    ["convert video", "video"],
    ["PDF tools", "pdf"],
    ["json formatter", "json"],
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

  it.each([
    ["html <a></a>", "tool:format <a></a>"],
    ["html &", "tool:format &"],
    ["hex #", "tool:color #"],
    ["merge pdf & zip", "tool:pdf pdf & zip"],
    ["qr page 🎉", "tool:qr page 🎉"],
    ["hash !", "tool:hash !"],
  ])("keeps the symbols after a tool's name: %j gives %j", (input, expected) => {
    expect(enter(input)).toBe(expected);
    expect(finder.target(expected)).toEqual(finder.target(input));
  });

  it.each([
    ["merge pdf.", "job:pdf-merge"],
    ["merge (pdf)", "job:pdf-merge"],
    ["csv/json", "job:docs-csvjson"],
    ["compile c#", "job:csharp-run"],
    ["dotnet run c# code", "job:csharp-run"],
  ])("still searches with ordinary punctuation and C#: %j gives %j", (input, expected) => {
    expect(enter(input)).toBe(expected);
  });

  // A single word opens a job only when it means that one job.
  it.each([
    ["unzip", "job:archive-open"],
    ["sign", "job:pdf-sign"],
    ["please sign", "job:pdf-sign"],
    // No other job has this word.
    ["app", "job:imgedit-icons"],
    // In the labels of several jobs, or only among the search words of several.
    ["picture", "text=picture"],
    ["page", "text=page"],
    ["make", "text=make"],
  ])("a single word: %j gives %j", (input, expected) => {
    expect(enter(input)).toBe(expected);
  });

  it("still hands a token over, whatever tool names stand before it", () => {
    const token = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.dGVzdC1zaWduYXR1cmU";
    for (const name of ["jwt", "hash", "base64"]) expect(enter(`${name} ${token}`)).toBe(`tool:hash ${token}`);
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
    for (const query of ["convert", "pdf", "screenshot", "qr page", "text to pdf", "jwt eyJ.x", "conv hello", "make"])
      for (const row of finder.rows(query, 50, { withText: true })) expect(finder.target(rowContent(row))).toEqual(row);
  });

  it("takes an unknown id for text", () => {
    for (const input of [
      "job:nope",
      "job:toString",
      "tool:nope x",
      "job:pdf-merge now",
      "action:nope",
      "action:qr-page x",
    ])
      expect(finder.target(input).kind).toBe("text");
  });
});

describe("actions (#315)", () => {
  const rows = (query: string, webPage?: boolean) =>
    finder.rows(query, 8, webPage === undefined ? {} : { webPage }).map(rowContent);

  it("stand above jobs and tools, but below an exact id or alias", () => {
    expect(rows("screenshot").slice(0, 3)).toEqual([
      "action:capture-region",
      "action:capture-visible",
      "job:photo-ocr",
    ]);
    expect(rows("qr page")[0]).toBe("action:qr-page");
    expect(rows("qr")).not.toContain("action:qr-page");
  });

  it("need a word for the action itself", () => {
    for (const query of ["page", "area", "this page", "take a window"])
      expect(
        rows(query).filter((row) => row.startsWith("action:")),
        query,
      ).toEqual([]);
  });

  it("need the whole word, or its start with at least 5 letters and at most 2 to go", () => {
    for (const query of ["cap", "capt", "sna", "snap", "scr", "scree", "screen", "screens", "vis", "visi", "qr pag"]) {
      expect(
        rows(query).filter((row) => row.startsWith("action:")),
        query,
      ).toEqual([]);
      expect(enter(query), query).not.toMatch(/^action:/);
    }
    for (const query of ["captu", "snapsh", "screensh", "screenshots"])
      expect(enter(query), query).toBe("action:capture-region");
    expect(enter("visib")).toBe("action:capture-visible");
  });

  it("leave out the QR code where the page has no web address", () => {
    expect(rows("qr page", true)).toContain("action:qr-page");
    expect(rows("qr page", false)).not.toContain("action:qr-page");
    expect(rows("screenshot", false)).toContain("action:capture-visible");
  });

  it.each(LANGUAGES)("are found by their names in %s", (lang) => {
    const t = message(lang);
    const local = createFinder(t);
    const open = (input: string) => show(local.target(input));
    for (const action of ACTIONS) expect(open(t(action.title)), t(action.title)).toBe(`action:${action.id}`);
    expect(open("screenshot")).toBe("action:capture-region");
    expect(open("qr page")).toBe("action:qr-page");
    expect(open("qr")).toBe("qr");
  });

  it.each(LANGUAGES)("have the English words too in %s, group by group", (lang) => {
    for (const { words, needs } of ACTIONS) {
      const groups = (l: string) =>
        message(l)(words)
          .split(" | ")
          .map((group) => group.split(" "));
      const [own, english] = [groups(lang), groups("en")];
      expect(own).toHaveLength(english.length);
      expect(own.length).toBeGreaterThanOrEqual(needs);
      english.forEach((group, i) => {
        expect(own[i], words).toEqual(expect.arrayContaining(group));
      });
    }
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
