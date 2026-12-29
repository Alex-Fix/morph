import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The picker is injected as one function, so it is checked as text: every handler that acts on the person's input
// must ignore events that page script fired itself.
const source = readFileSync(new URL("../src/picker.ts", import.meta.url), "utf8");

describe("region picker", () => {
  it("ignores untrusted (synthetic) events in the pointer and key handlers", () => {
    for (const handler of [
      'host.addEventListener("pointerdown", (event) => {',
      'host.addEventListener("pointermove", (event) => {',
      'host.addEventListener("pointerup", (event) => {',
      "function onKey(event: KeyboardEvent): void {",
      "function onFocus(event: FocusEvent): void {",
    ]) {
      const at = source.indexOf(handler);
      expect(at, handler).toBeGreaterThan(-1);
      expect(source.slice(at, at + 300), handler).toContain("event.isTrusted");
    }
  });
});
