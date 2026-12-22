import { describe, expect, it } from "vitest";
import { connectableMatches, isAllowedOrigin as isAllowed, LOCAL_ORIGIN } from "../src/origins.ts";
import { failure, parseTakeRequest } from "../src/protocol.ts";

const isAllowedOrigin = (origin: unknown, dev: boolean) => isAllowed(origin, dev ? LOCAL_ORIGIN : undefined);

describe("sender.origin", () => {
  const good = "https://morph.alexfix.dev";
  it("accepts Morph in every build", () => {
    expect(isAllowedOrigin(good, false)).toBe(true);
    expect(isAllowedOrigin(good, true)).toBe(true);
  });

  it.each([
    "https://morph.alexfix.dev.evil.com",
    "https://evil.com/morph.alexfix.dev",
    "https://morph.alexfix.dev:8443",
    "https://xmorph.alexfix.dev",
    "https://morph.alexfix.dev@evil.com",
    "https://sub.morph.alexfix.dev",
    "http://morph.alexfix.dev",
    "https://morph.alexfix.dev/",
    "HTTPS://MORPH.ALEXFIX.DEV",
    "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
    "null",
    "",
  ])("rejects %s in both builds", (origin) => {
    expect(isAllowedOrigin(origin, false)).toBe(false);
    expect(isAllowedOrigin(origin, true)).toBe(false);
  });

  it("rejects a missing or non-string origin", () => {
    for (const value of [undefined, null, 5, {}, ["https://morph.alexfix.dev"]]) {
      expect(isAllowedOrigin(value, true)).toBe(false);
    }
  });

  it("accepts a local Morph only in the development build, with or without a port", () => {
    for (const origin of ["http://127.0.0.1", "http://127.0.0.1:4200", "http://localhost", "http://localhost:4310"]) {
      expect(isAllowedOrigin(origin, true)).toBe(true);
      expect(isAllowedOrigin(origin, false)).toBe(false);
    }
  });

  it("rejects look-alikes of the local origins in the development build", () => {
    for (const origin of [
      "https://127.0.0.1:4200",
      "http://127.0.0.1.evil.com",
      "http://localhost.evil.com",
      "http://127.0.0.10",
      "http://localhost:80a",
      "http://localhost:123456",
      "http://user@localhost",
      "http://[::1]:4200",
      "http://192.168.0.111:4200",
    ]) {
      expect(isAllowedOrigin(origin, true)).toBe(false);
    }
  });

  describe("a development build told about a LAN Morph (MORPH_ORIGIN)", () => {
    const lan = "https://192.168.0.111:4200";
    const accepts = (origin: unknown) => isAllowed(origin, LOCAL_ORIGIN, lan);

    it("accepts exactly that origin", () => {
      expect(accepts(lan)).toBe(true);
      expect(accepts("https://morph.alexfix.dev")).toBe(true);
      expect(accepts("http://localhost:4200")).toBe(true);
    });

    it.each([
      "https://192.168.0.111.evil.com",
      "https://192.168.0.111.evil.com:4200",
      "https://192.168.0.111",
      "https://192.168.0.111:4201",
      "https://192.168.0.111:42000",
      "http://192.168.0.111:4200",
      "https://192.168.0.11:4200",
      "https://192.168.0.1111:4200",
      "https://192.168.0.111:4200/",
      "https://192.168.0.111:4200@evil.com",
      "https://evil.com@192.168.0.111:4200",
      "https://x.192.168.0.111:4200",
    ])("rejects %s", (origin) => {
      expect(accepts(origin)).toBe(false);
    });

    it("is not accepted without it (store build, or no MORPH_ORIGIN)", () => {
      expect(isAllowed(lan, undefined, undefined)).toBe(false);
      expect(isAllowed(lan, LOCAL_ORIGIN)).toBe(false);
    });
  });

  it("matches the manifest patterns per build", () => {
    expect(connectableMatches(false)).toEqual(["https://morph.alexfix.dev/*"]);
    expect(connectableMatches(true)).toEqual([
      "https://morph.alexfix.dev/*",
      "http://127.0.0.1/*",
      "http://localhost/*",
    ]);
  });

  it("adds the pattern of a LAN origin to the development build only (the pattern ignores the port)", () => {
    expect(connectableMatches(true, "https://192.168.0.111:4200")).toEqual([
      "https://morph.alexfix.dev/*",
      "http://127.0.0.1/*",
      "http://localhost/*",
      "https://192.168.0.111/*",
    ]);
    expect(connectableMatches(true, "http://morph.lan")).toContain("http://morph.lan/*");
    expect(connectableMatches(false, "https://192.168.0.111:4200")).toEqual(["https://morph.alexfix.dev/*"]);
  });

  it("adds nothing for the production or a local origin", () => {
    const base = connectableMatches(true);
    expect(connectableMatches(true, "https://morph.alexfix.dev")).toEqual(base);
    expect(connectableMatches(true, "http://localhost:4200")).toEqual(base);
    expect(connectableMatches(true, "http://127.0.0.1:4200")).toEqual(base);
  });

  it("refuses something that is not an origin", () => {
    for (const bad of ["192.168.0.111", "https://a.b/path", "https://user@a.b", "ftp://a.b", "https://*.a.b"]) {
      expect(() => connectableMatches(true, bad)).toThrow();
    }
  });
});

describe("message validation", () => {
  const id = "AAAAAAAAAAAAAAAAAAAAAA";
  it("accepts a v1 take", () => {
    expect(parseTakeRequest({ v: 1, type: "morph.take", id })).toEqual({ v: 1, type: "morph.take", id });
  });
  it("ignores extra fields", () => {
    expect(parseTakeRequest({ v: 1, type: "morph.take", id, extra: true })).toEqual({ v: 1, type: "morph.take", id });
  });
  it.each([undefined, null, "take", 5, [], [1, 2]])("answers unsupported to %j", (message) => {
    expect(parseTakeRequest(message)).toEqual(failure("unsupported"));
  });
  it("answers unsupported to another version or type", () => {
    expect(parseTakeRequest({ v: 2, type: "morph.take", id })).toEqual(failure("unsupported"));
    expect(parseTakeRequest({ type: "morph.take", id })).toEqual(failure("unsupported"));
    expect(parseTakeRequest({ v: 1, type: "take", id })).toEqual(failure("unsupported"));
  });
  it("answers gone to an id that cannot have been issued", () => {
    for (const bad of [undefined, 5, "", "short", `${id}A`, "AAAAAAAAAAAAAAAAAAAAA!", "AAAAAAAAAAAAAAAAAAAAA=", {}]) {
      expect(parseTakeRequest({ v: 1, type: "morph.take", id: bad })).toEqual(failure("gone"));
    }
  });
});
