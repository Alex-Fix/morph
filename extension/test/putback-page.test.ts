/* eslint-disable @typescript-eslint/no-deprecated -- the tests stub the deprecated execCommand on purpose */
// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyPutback, markTarget as markWith } from "../src/putback-page.ts";

const TTL = 60_000;

/** What the browser would report as the selection text: the focused field's selected part, or the page selection. */
function selected(): string {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)
    return el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0);
  return getSelection()?.toString() ?? "";
}
const markTarget = (id: string, ttl: number, max: number, text: string = selected()): boolean =>
  markWith(id, ttl, max, text);

function field(html: string): HTMLInputElement | HTMLTextAreaElement {
  document.body.innerHTML = html;
  const element = document.body.firstElementChild as HTMLInputElement | HTMLTextAreaElement;
  element.focus();
  return element;
}

afterEach(() => {
  Reflect.deleteProperty(document, "execCommand");
});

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

describe("markTarget refuses a different selection", () => {
  it("refuses when the field's selection is not the text the browser reported", () => {
    const area = field("<textarea>hello world</textarea>");
    area.setSelectionRange(0, 5);
    expect(markTarget("a", TTL, 20, "world")).toBe(false);
    expect(markTarget("a", TTL, 20, "hello")).toBe(true);
  });

  it("treats line ends and no-break spaces as the same", () => {
    const area = field("<textarea>a\nb c</textarea>");
    area.setSelectionRange(0, 5);
    expect(markTarget("a", TTL, 20, "a\r\nb\u00a0c")).toBe(true);
  });

  it("a refused mark evicts nothing", () => {
    const area = field("<textarea>hello world</textarea>");
    area.setSelectionRange(0, 5);
    expect(markTarget("a", TTL, 2)).toBe(true);
    expect(markTarget("b", TTL, 2)).toBe(true);
    expect(markTarget("c", TTL, 2, "nope")).toBe(false);
    const marks = (globalThis as unknown as { __morphPutback: Map<string, unknown> }).__morphPutback;
    expect([...marks.keys()]).toEqual(["a", "b"]);
  });

  it("expired marks are swept when another is taken", () => {
    const area = field("<textarea>abc</textarea>");
    area.setSelectionRange(0, 3);
    markTarget("old", -1, 20);
    markTarget("live", TTL, 20);
    const marks = (globalThis as unknown as { __morphPutback: Map<string, unknown> }).__morphPutback;
    marks.set("old2", { until: 0 });
    expect(applyPutback("live", "x")).toBe("ok");
    expect([...marks.keys()]).toEqual([]);
  });
});

describe("applyPutback in a contentEditable host", () => {
  function editable(): HTMLElement {
    document.body.innerHTML = "<div>pre {x} post</div>";
    const el = document.body.firstElementChild as HTMLElement;
    Object.defineProperty(el, "isContentEditable", { value: true });
    el.tabIndex = 0;
    el.focus();
    const range = document.createRange();
    range.setStart(el.firstChild as Text, 4);
    range.setEnd(el.firstChild as Text, 7);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
    return el;
  }

  it("leaves the edit to the browser when insertText works", () => {
    const el = editable();
    const exec = vi.fn(() => true);
    document.execCommand = exec;
    expect(markTarget("a", TTL, 20)).toBe(true);
    expect(applyPutback("a", "NEW")).toBe("ok");
    expect(exec).toHaveBeenCalledWith("insertText", false, "NEW");
    // The stub did no edit, and nothing else did: no double write.
    expect(el.textContent).toBe("pre {x} post");
  });

  it("falls back to a range edit and an input event when insertText is refused", () => {
    const el = editable();
    document.execCommand = vi.fn(() => false);
    let inputs = 0;
    el.addEventListener("input", () => {
      inputs++;
    });
    expect(markTarget("a", TTL, 20)).toBe(true);
    expect(applyPutback("a", "NEW")).toBe("ok");
    expect(el.textContent).toBe("pre NEW post");
    expect(inputs).toBe(1);
  });

  it("falls back when execCommand does not exist or throws", () => {
    const el = editable();
    document.execCommand = vi.fn(() => {
      throw new Error("nope");
    });
    markTarget("a", TTL, 20);
    expect(applyPutback("a", "NEW")).toBe("ok");
    expect(el.textContent).toBe("pre NEW post");
  });

  it("says changed when the selected text was edited, gone when the host is removed", () => {
    const el = editable();
    markTarget("a", TTL, 20);
    (el.firstChild as Text).data = "pre {y} post";
    expect(applyPutback("a", "NEW")).toBe("changed");
    const again = editable();
    markTarget("b", TTL, 20);
    again.remove();
    expect(applyPutback("b", "NEW")).toBe("gone");
  });
});

describe("applyPutback edge cases of fields", () => {
  it("trusts a browser edit that was cut short (maxlength): no second write", () => {
    const input = field('<input type="text" maxlength="5" value="ab cd">');
    input.setSelectionRange(0, 2);
    markTarget("a", TTL, 20);
    document.execCommand = vi.fn(() => true);
    expect(applyPutback("a", "123456789")).toBe("ok");
    expect(input.value).toBe("ab cd");
  });

  it("a single-line input never ends up with a line break through the fallback", () => {
    const input = field('<input type="text" value="x=ab y">');
    input.setSelectionRange(2, 4);
    markTarget("a", TTL, 20);
    expect(applyPutback("a", "1\n2")).toBe("ok");
    expect(input.value).not.toContain("\n");
  });

  it("a textarea keeps line breaks", () => {
    const area = field("<textarea>x=ab y</textarea>");
    area.setSelectionRange(2, 4);
    markTarget("a", TTL, 20);
    expect(applyPutback("a", "1\n2")).toBe("ok");
    expect(area.value).toBe("x=1\n2 y");
  });
});

describe("the injected code listens to nothing", () => {
  const source = readFileSync(resolve(process.cwd(), "src/putback-page.ts"), "utf8");
  it("adds no event listeners, so a synthetic page event cannot trigger a write", () => {
    expect(source).not.toContain("addEventListener");
    expect(source).not.toContain("onmessage");
  });
});
