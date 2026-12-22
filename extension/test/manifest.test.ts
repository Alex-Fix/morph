import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildManifest, DEV_KEY, MINIMUM_CHROME_VERSION } from "../src/manifest.ts";
import { MENU_ENTRIES } from "../src/menus.ts";

/** Chrome's extension id for a public key: the first 32 hex digits of its SHA-256, with the letters a-p. */
function extensionId(key: string): string {
  const hex = createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32);
  return hex
    .split("")
    .map((d) => String.fromCharCode(97 + parseInt(d, 16)))
    .join("");
}

const dev = buildManifest("1.2.3", { store: false });
const store = buildManifest("1.2.3", { store: true });

describe("manifest", () => {
  it("asks for exactly these permissions, and no host permissions", () => {
    for (const manifest of [dev, store]) {
      expect(manifest.permissions).toEqual(["activeTab", "contextMenus", "scripting", "sidePanel"]);
      expect(manifest).not.toHaveProperty("host_permissions");
      expect(manifest.permissions).not.toContain("storage");
      expect(manifest.optional_host_permissions).toEqual(["https://*/*", "http://*/*"]);
      expect(manifest).not.toHaveProperty("optional_permissions");
      expect(manifest).not.toHaveProperty("content_scripts");
      expect(manifest).not.toHaveProperty("content_security_policy");
      expect(manifest).not.toHaveProperty("web_accessible_resources");
    }
  });

  it("declares the capture and open shortcuts and nothing that needs a new permission", () => {
    for (const manifest of [dev, store]) {
      expect(manifest.commands).toEqual({
        "open-selection": { suggested_key: { default: "Alt+M" }, description: "__MSG_commandOpenSelection__" },
        "open-home": { suggested_key: { default: "Alt+Shift+M" }, description: "__MSG_commandOpenHome__" },
        "capture-region": { suggested_key: { default: "Alt+Shift+R" }, description: "__MSG_commandCaptureRegion__" },
        "capture-visible": { suggested_key: { default: "Alt+Shift+V" }, description: "__MSG_commandCaptureVisible__" },
      });
    }
  });

  it("is Manifest V3 with localised name and description and an omnibox keyword", () => {
    expect(store).toMatchObject({
      manifest_version: 3,
      name: "__MSG_extName__",
      description: "__MSG_extDescription__",
      default_locale: "en",
      version: "1.2.3",
      omnibox: { keyword: "m" },
      options_page: "options.html",
      background: { service_worker: "background.js", type: "module" },
      minimum_chrome_version: MINIMUM_CHROME_VERSION,
    });
    expect(Number(MINIMUM_CHROME_VERSION)).toBeGreaterThanOrEqual(116);
  });

  it("has no default popup, so a click on the button opens Morph (the popup is set at runtime)", () => {
    expect(store.action).not.toHaveProperty("default_popup");
  });

  it("lets only Morph connect in the store build", () => {
    expect(store.externally_connectable).toEqual({ matches: ["https://morph.alexfix.dev/*"] });
  });

  it("lets a local Morph connect in the development build as well", () => {
    expect(dev.externally_connectable).toEqual({
      matches: ["https://morph.alexfix.dev/*", "http://127.0.0.1/*", "http://localhost/*"],
    });
  });

  it("adds a LAN Morph (MORPH_ORIGIN) to the development build only", () => {
    const lan = buildManifest("1.2.3", { store: false, origin: "https://192.168.0.111:4200" });
    expect(lan.externally_connectable).toEqual({
      matches: ["https://morph.alexfix.dev/*", "http://127.0.0.1/*", "http://localhost/*", "https://192.168.0.111/*"],
    });
    expect(lan.key).toBe(DEV_KEY);
    const noOrigin = buildManifest("1.2.3", { store: false, origin: "https://morph.alexfix.dev" });
    expect(noOrigin).toEqual(dev);
  });

  it("leaves no trace of a LAN origin in the store build", () => {
    const storeWithOrigin = buildManifest("1.2.3", { store: true, origin: "https://192.168.0.111:4200" });
    expect(storeWithOrigin).toEqual(store);
    expect(JSON.stringify(storeWithOrigin)).not.toContain("192.168");
  });

  it("has the key only in the development build", () => {
    expect(dev.key).toBe(DEV_KEY);
    expect(store).not.toHaveProperty("key");
  });

  it("the development key gives the id Morph's list needs", () => {
    expect(extensionId(DEV_KEY)).toMatch(/^[a-p]{32}$/);
    expect(extensionId(DEV_KEY)).toBe(DEV_EXTENSION_ID);
  });

  it("never carries a private key", () => {
    expect(JSON.stringify(dev)).not.toMatch(/PRIVATE KEY/);
    expect(DEV_KEY).toMatch(/^MII[A-Za-z0-9+/]+=*$/);
    // A public RSA-2048 SubjectPublicKeyInfo is 294 bytes; a private key is much longer.
    expect(Buffer.from(DEV_KEY, "base64")).toHaveLength(294);
  });

  it("points at files that exist in src (pages, icons)", () => {
    const icons = readdirSync(new URL("../icons", import.meta.url));
    for (const file of Object.values(store.icons as Record<string, string>))
      expect(icons).toContain(file.split("/")[1]);
    for (const page of ["popup", "options"]) {
      expect(readFileSync(new URL(`../src/${page}/${page}.html`, import.meta.url), "utf8")).toContain("<script");
    }
  });

  it("has a menu entry list that matches the options page", () => {
    const html = readFileSync(new URL("../src/options/options.html", import.meta.url), "utf8");
    expect(html).toContain('id="menu-image"');
    expect(MENU_ENTRIES.filter((e) => e.kind === "image")).toHaveLength(4);
    expect(MENU_ENTRIES.filter((e) => e.kind === "text")).toHaveLength(7);
  });
});

/** The id of the repository's development key (the one Morph's accepted-ids list names for a development build). */
const DEV_EXTENSION_ID = extensionId(DEV_KEY);
