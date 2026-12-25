// The manifest, built per flavour. Store build: no `key` (the store assigns the id), only the production Morph origin.
// Development build: a fixed `key` (stable id for unpacked loads and for Morph's id list) and a local Morph as well.
import { connectableMatches } from "./origins.ts";
import { OPTIONAL_HOST_PERMISSIONS, PERMISSIONS } from "./permissions.ts";

/**
 * The public half of the development key pair. The private half is in the gitignored extension/keys/ folder of
 * whoever generated it and is never committed. Its id: see DEV_EXTENSION_ID in test/manifest.test.ts.
 */
export const DEV_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAuD8/ujarI+ppSAiz8WtbqoRoop7DAHliAPU9U1WUZayKqWs+Tx9yc/691dCuOjwSzvMMrKkLX9ybnXfK8SkZIZXwVS5sQBfRMLiAmHa2+Fbq2GOTat/Dx6NmYsZifldxT8m9VULFfFwH6dt5HB99DGpWm6Xo/YJlY1nh1Qha5pQZ8n5y9OFzXSI3AYu9S6o4L321bxRsOEKgOIROWJ9q/A5sZ9PjvMDyIZF7gjxBHERByFJhK9G5tT2tQ6b/mBKJtVUJ4uFNPTGIBml0S7xmlmsoXJ4fOrk4zlA84cw3d/9250vGnu5QTDChyaq1SnaRcinDHUZ5dMxLPwkskrK26wIDAQAB";

export { OPTIONAL_HOST_PERMISSIONS, PERMISSIONS };
/** sidePanel needs 114; sidePanel.open() needs 116. */
export const MINIMUM_CHROME_VERSION = "116";

export type Manifest = Record<string, unknown>;

export function buildManifest(version: string, options: { store: boolean; origin?: string }): Manifest {
  const manifest: Manifest = {
    manifest_version: 3,
    name: "__MSG_extName__",
    description: "__MSG_extDescription__",
    version,
    default_locale: "en",
    minimum_chrome_version: MINIMUM_CHROME_VERSION,
    icons: {
      "16": "icons/icon-16.png",
      "32": "icons/icon-32.png",
      "48": "icons/icon-48.png",
      "128": "icons/icon-128.png",
    },
    action: {
      default_title: "__MSG_actionTitle__",
      default_icon: { "16": "icons/icon-16.png", "32": "icons/icon-32.png" },
    },
    commands: {
      // Chrome allows four suggested keys. Alt+M may be taken (or typed as a character on some layouts): the person
      // can change both at chrome://extensions/shortcuts; an unassigned shortcut is simply off.
      "open-selection": {
        suggested_key: { default: "Alt+M" },
        description: "__MSG_commandOpenSelection__",
      },
      "open-home": {
        suggested_key: { default: "Alt+Shift+M" },
        description: "__MSG_commandOpenHome__",
      },
      // Not Alt+Shift+R: that is Chrome's own "Open in reading mode", so Chrome leaves it unassigned.
      "capture-region": {
        suggested_key: { default: "Alt+Shift+S" },
        description: "__MSG_commandCaptureRegion__",
      },
      "capture-visible": {
        suggested_key: { default: "Alt+Shift+V" },
        description: "__MSG_commandCaptureVisible__",
      },
    },
    options_page: "options.html",
    background: { service_worker: "background.js", type: "module" },
    omnibox: { keyword: "m" },
    permissions: [...PERMISSIONS],
    optional_host_permissions: [...OPTIONAL_HOST_PERMISSIONS],
    externally_connectable: { matches: connectableMatches(!options.store, options.origin) },
  };
  if (!options.store) manifest.key = DEV_KEY;
  return manifest;
}
