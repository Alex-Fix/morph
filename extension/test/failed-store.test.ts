import { describe, expect, it } from "vitest";
import { MAX_FAILED, noteFailed, wasFailed } from "../src/failed-store.ts";

const id = (n: number) => String(n).padStart(22, "A");

describe("failed hand-overs", () => {
  it("remembers the last few ids", async () => {
    expect(await wasFailed(id(0))).toBe(false);
    for (let n = 0; n <= MAX_FAILED; n++) await noteFailed(id(n));
    expect(await wasFailed(id(MAX_FAILED))).toBe(true);
    expect(await wasFailed(id(1))).toBe(true);
    expect(await wasFailed(id(0))).toBe(false);
  });
});
