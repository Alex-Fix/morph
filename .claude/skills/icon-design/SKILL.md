---
name: icon-design
description: Designing or changing the Morph logo, app icon, favicon or social image. Use when asked for icon or logo mockups, a new brand mark, or when touching web/public/icons, favicon.svg, og-image.png or manifest icons.
---

# Icon and logo design (Morph)

Morph converts and transforms things on your device. The mark should say "one thing becomes another" and stay clear at 16 px.

## Process
1. Start with one idea in a sentence ("sharp becomes round"), not a list of decorations. Make 4 to 6 concepts around it, vary the idea's expression, not just the colors.
2. Draw as plain SVG on a 512x512 canvas, one file per concept. No fonts, no filters, no external refs (text must be outlined paths). Keep shapes simple and geometric.
3. Render a contact sheet with Playwright (Chrome): each concept large, plus 48, 32 and 16 px, on dark and light backgrounds. Look at it yourself before showing it. Drop what is mush at 16 px.
4. Show the sheet to the user with a recommendation and the reason. Wait for a pick before touching the repo.
5. Only then build the real set.

## Rules
- Palette: 3 to 4 named colors at most, chosen deliberately (not a default blue-purple gradient, not a generic gradient tile). Check contrast of the mark against the tile; the mark must read in grayscale.
- Silhouette first: it must be recognizable as a blurred 16 px blob. One focal shape, generous padding (about 20% each side), optical centering.
- Same mark everywhere: tab favicon, app icon, maskable, Apple touch icon, social card. The maskable icon keeps the mark inside the central 80% safe circle; the full-bleed background fills the square (no rounded corners in maskable or apple-touch, the OS rounds them).
- Light and dark: the favicon must work on both tab colors (use a tile, or `prefers-color-scheme` in favicon.svg).
- No text in the icon except a letter that is the mark itself.

## Files to update together
`web/public/favicon.svg`, `favicon.ico`, `web/public/icons/{icon.svg,icon-192.png,icon-512.png,maskable-512.png,apple-touch-icon.png,favicon-32.png,favicon-96.png}`, `web/public/og-image.png` (1200x630), `manifest.webmanifest` (`theme_color`, `background_color` if the tile color changes), the in-app logo (`.logo` in `web/src/app/app.scss`, currently a letter in a square), README, and rebuild (`npm run build` verifies icons are referenced and prefetched).

## Check before the PR
Regenerate rasters with `cd web && npm run icons` (renders from the SVGs with true alpha, then `check:icons` must report no light fringe). The in-app `.logo` is an `<img>` of `icons/icon.svg` with no background or border-radius of its own; a CSS background behind it shows as a halo on dark themes.
Build passes, `check:assets` passes, install the PWA or view `/manifest.webmanifest` icons in a browser, look at 16/32/180/192/512 renders and the og image, and run the reviewer and Playwright tester agents.
