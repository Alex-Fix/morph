// Every permission the extension asks for, in one place (the manifest and the tests read it). Why each one:
// activeTab   the one tab where the user clicked a Morph entry, for that click only (reading a blob: or same-site image)
// contextMenus the Morph entries in the right-click menu
// scripting   runs one function in that clicked tab to read the image the user picked (needs activeTab)
// sidePanel   shows Morph beside the page
// No `storage`: settings and the one-time payload are in the extension's own IndexedDB. No host permissions: reading
// images of other sites is an optional permission the user grants on the settings page.
export const PERMISSIONS = ["activeTab", "contextMenus", "scripting", "sidePanel"] as const;
export const OPTIONAL_HOST_PERMISSIONS = ["https://*/*", "http://*/*"] as const;
