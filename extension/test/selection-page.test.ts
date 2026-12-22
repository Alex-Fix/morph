// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { readSelection } from "../src/selection-page.ts";

const MAX = 100;

beforeEach(() => {
  document.body.innerHTML = "";
  getSelection()?.removeAllRanges();
});

function selectNode(node: Node): void {
  const range = document.createRange();
  range.selectNodeContents(node);
  getSelection()?.removeAllRanges();
  getSelection()?.addRange(range);
}

describe("readSelection", () => {
  it("returns the selected page text", () => {
    document.body.innerHTML = "<p id='p'>hello world</p>";
    selectNode(document.getElementById("p") as Node);
    expect(readSelection(MAX)).toMatchObject({ text: "hello world" });
  });

  it("returns the selected part of a textarea or text input", () => {
    document.body.innerHTML = "<textarea id='t'>abc def</textarea>";
    const area = document.getElementById("t") as HTMLTextAreaElement;
    area.focus();
    area.setSelectionRange(4, 7);
    expect(readSelection(MAX)?.text).toBe("def");
  });

  it("never reads a password field", () => {
    document.body.innerHTML = "<input id='i' type='password' value='hunter2'>";
    const input = document.getElementById("i") as HTMLInputElement;
    input.focus();
    input.setSelectionRange(0, 7);
    expect(readSelection(MAX)).toBeNull();
  });

  it("returns null when nothing is selected", () => {
    document.body.innerHTML = "<p>nothing</p>";
    expect(readSelection(MAX)).toBeNull();
  });

  it("cuts the text one character past the limit so a too-large selection is recognised", () => {
    document.body.innerHTML = `<p id='p'>${"x".repeat(500)}</p>`;
    selectNode(document.getElementById("p") as Node);
    expect(readSelection(MAX)?.text).toHaveLength(MAX + 1);
  });

  it("returns the address of a selected image when no text is selected", () => {
    document.body.innerHTML = "<div id='d'><img src='https://img.example.com/a.png'></div>";
    selectNode(document.getElementById("d") as Node);
    expect(readSelection(MAX)).toEqual({ text: "", imageSrc: "https://img.example.com/a.png", focused: true });
  });

  it("treats whitespace-only text as no text, so a selected image is returned", () => {
    document.body.innerHTML = "<div id='d'> <img src='https://img.example.com/b.png'> </div>";
    selectNode(document.getElementById("d") as Node);
    expect(readSelection(MAX)).toMatchObject({ text: "", imageSrc: "https://img.example.com/b.png" });
  });

  it("registers no event listener and has no side effects on the page", () => {
    const source = readFileSync(resolve(process.cwd(), "src/selection-page.ts"), "utf8");
    expect(source).not.toMatch(/addEventListener|onclick|MutationObserver|document\.write|\.innerHTML\s*=/);
    document.body.innerHTML = "<p id='p'>x</p>";
    selectNode(document.getElementById("p") as Node);
    const before = document.body.innerHTML;
    readSelection(MAX);
    expect(document.body.innerHTML).toBe(before);
  });
});
