// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { applyPutback, markTarget } from "../src/putback-page.ts";

const TTL = 60_000;

function field(html: string): HTMLInputElement | HTMLTextAreaElement {
  document.body.innerHTML = html;
  const element = document.body.firstElementChild as HTMLInputElement | HTMLTextAreaElement;
  element.focus();
  return element;
}

beforeEach(() => {
  document.body.innerHTML = "";
  (globalThis as Record<string, unknown>).__morphPutback = undefined;
});

describe("markTarget", () => {
  it("marks a textarea with a selection", () => {
    const area = field("<textarea>hello world</textarea>");
    area.setSelectionRange(6, 11);
    expect(markTarget("a", TTL, 20)).toBe(true);
  });

  it("marks a text input", () => {
    const input = field('<input type="text" value="abc def">');
    input.setSelectionRange(0, 3);
    expect(markTarget("a", TTL, 20)).toBe(true);
  });

  it("refuses a collapsed selection, a password, a number, a read-only or disabled field", () => {
    const input = field('<input type="text" value="abc">');
    input.setSelectionRange(1, 1);
    expect(markTarget("a", TTL, 20)).toBe(false);
    for (const html of [
      '<input type="password" value="abc">',
      '<input type="number" value="123">',
      '<input type="text" value="abc" readonly>',
      "<textarea readonly>abc</textarea>",
    ]) {
      const f = field(html);
      try {
        f.setSelectionRange(0, 2);
      } catch {
        // number inputs have no selection range
      }
      expect(markTarget("b", TTL, 20), html).toBe(false);
    }
  });

  it("refuses when nothing editable has focus", () => {
    document.body.innerHTML = "<p>some text</p>";
    expect(markTarget("a", TTL, 20)).toBe(false);
    (document.activeElement as HTMLElement | null)?.blur();
    expect(markTarget("a", TTL, 20)).toBe(false);
  });

  it("keeps at most the given number of marks", () => {
    const area = field("<textarea>hello world</textarea>");
    area.setSelectionRange(0, 5);
    for (const id of ["a", "b", "c"]) expect(markTarget(id, TTL, 2)).toBe(true);
    const marks = (globalThis as unknown as { __morphPutback: Map<string, unknown> }).__morphPutback;
    expect([...marks.keys()]).toEqual(["b", "c"]);
  });

  it("returns only a boolean and keeps the text in the isolated world, not on the page", () => {
    const area = field("<textarea>hello world</textarea>");
    area.setSelectionRange(0, 5);
    expect(markTarget("a", TTL, 20)).toBe(true);
    expect(document.documentElement.outerHTML).not.toContain("__morph");
  });
});

describe("applyPutback", () => {
  it("replaces the selected text of a textarea and fires an input event", () => {
    const area = field("<textarea>say hello now</textarea>");
    area.setSelectionRange(4, 9);
    markTarget("a", TTL, 20);
    let inputs = 0;
    area.addEventListener("input", () => {
      inputs++;
    });
    expect(applyPutback("a", "HELLO")).toBe("ok");
    expect(area.value).toBe("say HELLO now");
    expect(inputs).toBe(1);
  });

  it("replaces the selected text of a text input", () => {
    const input = field('<input type="text" value="aaa bbb ccc">');
    input.setSelectionRange(4, 7);
    markTarget("a", TTL, 20);
    expect(applyPutback("a", "X")).toBe("ok");
    expect(input.value).toBe("aaa X ccc");
  });

  it("is single use", () => {
    const area = field("<textarea>abc</textarea>");
    area.setSelectionRange(0, 3);
    markTarget("a", TTL, 20);
    expect(applyPutback("a", "1")).toBe("ok");
    expect(applyPutback("a", "2")).toBe("gone");
    expect(area.value).toBe("1");
  });

  it("says changed, and writes nothing, when the selected text is no longer there", () => {
    const area = field("<textarea>say hello now</textarea>");
    area.setSelectionRange(4, 9);
    markTarget("a", TTL, 20);
    area.value = "say howdy now";
    expect(applyPutback("a", "HELLO")).toBe("changed");
    expect(area.value).toBe("say howdy now");
  });

  it("says changed when text was typed before the selection (the offsets moved)", () => {
    const area = field("<textarea>say hello now</textarea>");
    area.setSelectionRange(4, 9);
    markTarget("a", TTL, 20);
    area.value = "oh, say hello now";
    expect(applyPutback("a", "HELLO")).toBe("changed");
  });

  it("says gone when the field was removed, became read-only, or the id is unknown or expired", () => {
    const area = field("<textarea>abc</textarea>");
    area.setSelectionRange(0, 3);
    markTarget("a", TTL, 20);
    area.remove();
    expect(applyPutback("a", "1")).toBe("gone");

    const again = field("<textarea>abc</textarea>");
    again.setSelectionRange(0, 3);
    markTarget("b", TTL, 20);
    again.readOnly = true;
    expect(applyPutback("b", "1")).toBe("gone");
    expect(again.value).toBe("abc");

    expect(applyPutback("never", "1")).toBe("gone");

    const late = field("<textarea>abc</textarea>");
    late.setSelectionRange(0, 3);
    markTarget("c", -1, 20);
    expect(applyPutback("c", "1")).toBe("gone");
  });

  it("does not touch another field", () => {
    document.body.innerHTML = "<textarea>one</textarea><textarea>two</textarea>";
    const [first, second] = Array.from(document.querySelectorAll("textarea"));
    first?.focus();
    first?.setSelectionRange(0, 3);
    markTarget("a", TTL, 20);
    second?.focus();
    expect(applyPutback("a", "X")).toBe("ok");
    expect(first?.value).toBe("X");
    expect(second?.value).toBe("two");
  });
});

describe("the injected code listens to nothing", () => {
  const source = readFileSync(resolve(process.cwd(), "src/putback-page.ts"), "utf8");
  it("adds no event listeners, so a synthetic page event cannot trigger a write", () => {
    expect(source).not.toContain("addEventListener");
    expect(source).not.toContain("onmessage");
  });
});
