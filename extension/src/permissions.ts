// Every permission the extension asks for, in one place (the manifest and the tests read it). Why each one:
// activeTab   the one tab where the user clicked a Morph entry, used a shortcut or the popup, or pressed Enter after the
//             "m" keyword in the address bar, for that action only (the clicked image, the selection, the field for "Put
//             result back", a screenshot, the page address for a QR code chosen in the address bar or the popup)
// contextMenus the Morph entries in the right-click menu
// scripting   runs one packaged function in that tab for the same actions (needs activeTab)
// sidePanel   shows Morph beside the page
// No `storage`: settings and the one-time payload are in the extension's own IndexedDB. No host permissions: reading
// images of other sites is an optional permission the user grants on the settings page.
export const PERMISSIONS = ["activeTab", "contextMenus", "scripting", "sidePanel"] as const;
export const OPTIONAL_HOST_PERMISSIONS = ["https://*/*", "http://*/*"] as const;
