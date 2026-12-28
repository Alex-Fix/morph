---
name: seo-discoverability
description: Search-engine and AI-agent discoverability for Morph. Use when adding a tool, changing the registry, routes, index.html, metadata, sitemap, robots, llms.txt or structured data, and before opening a PR that changes any of them.
---

# Search and AI-agent discoverability

Morph is a client-rendered app. Crawlers and AI agents that do not run JavaScript only see what is in the HTML file. So every tool has its own static HTML page with real text, and the same facts live in `llms.txt` and structured data.

## How it is built

- `web/src/app/core/tools/tool-registry.ts` is the single source: id, name, group, description of each tool. Write descriptions as one to three short sentences about what the tool does, with the words people search for ("convert", "PDF", "JSON", "compress").
- `npm run build` runs `ng build`, then `scripts/seo.mjs`, then `ngsw-config` again so the service worker's file hashes match the rewritten pages. Plain `ng build` skips the SEO output; use it only for quick local builds. The script reads the registry and writes into `dist/web/browser/`:
  - `<id>/index.html` for every ready tool and `privacy/index.html`: unique `<title>`, meta description, canonical, Open Graph, Twitter card, JSON-LD (`WebApplication`, `BreadcrumbList`), and a short text fallback inside `<app-root>`.
  - `index.html` (home) with `WebSite`, `WebApplication` and an `ItemList` of all tools.
  - `sitemap.xml`, `robots.txt` (with the Sitemap line), `llms.txt` and `llms-full.txt`.
- `SITE_URL` (environment variable, no trailing slash) is the public origin. Without it the build still works but writes no canonical URLs, sitemap or absolute Open Graph URLs, and prints a warning. Set it in the deploy build.
- Translated pages: `web/src/app/core/seo/lang/<code>.json` holds each language's titles, descriptions and tool names/descriptions; the build writes `/<code>/...` pages with hreflang alternates and the sitemap lists them. When you add a tool, add its entry to every language file (a spec fails otherwise).
- Never redirect by browser language on the web: only a language the visitor chose redirects (`langRedirect` in `core/i18n/i18n.ts`). Everyone else gets an offer (`core/i18n/language-offer.ts`), which stays out of the static pages.
- At runtime `core/seo/seo.service.ts` keeps title, description, canonical and Open Graph tags correct while the user navigates, using the same wording as the build script (a unit test checks they agree).
- Hosting must serve `/<id>` from `/<id>/index.html` and fall back to `/index.html` for unknown paths (`try_files $uri $uri/index.html /index.html`).

## Checklist for a new or changed tool

1. Registry entry has a precise name and a short description. No marketing words, no "best", no claims that are not true. Names (`docs/design/2026-12-23-tool-names-and-groups.md`):
   - Everyday tools say what you do ("Resize a photo"); developer tools keep the noun people search for ("JSON formatter").
   - In a tool with job links (`core/search/jobs.ts`) the name covers only its first tab. Search hides a job link when all typed words are in one tool's name, so a name with the words of another job ("Convert or trim a video") hides that job. The same goes for each translated name together with the English one.
   - At most 32 characters in English; a translated full title at most 75. Never the same text as a job label.
   - Descriptions of everyday tools: 60 to 200 characters, an example first, no "nothing is uploaded" (short ones get that sentence in search results).
   - After a rename, put the old English words into `ALIASES` and the old nouns into the aliases of `extension/src/tools.json`.
   - A tool without a job link (also the video, C# and spreadsheet tools) needs `search:tool:<id>` (what people type to find it, not a translation) in all eight `core/i18n/lang/<code>/jobs.ts`; `jobs.spec.ts` fails otherwise.
   - A new group also needs a line in `CATEGORIES` of `scripts/seo-lib.mjs`.
2. Keep each registry entry on one line with single-quoted id, name, group and description (the build fails loudly if the parser cannot read an entry). Run `npm run build` (with `SITE_URL=https://example.test` to see the full output). Open `dist/web/browser/<id>/index.html` and check: one `<h1>`, title under 60 characters, description 70-160 characters, canonical, JSON-LD parses.
3. `sitemap.xml` and `llms.txt` list the tool. The `seo` unit tests pass (they fail when a tool is missing or the title/description wording differs between the build script and the app).
4. The fallback text matches what the page really does; it must never promise features the tool lacks.
5. No user content, file names or personal data in any metadata. Nothing here may call the network.

## Rules for the content

- Titles: "<Tool name> online, free and private | Morph". Descriptions say what it does, that it runs in the browser, and that files are not uploaded.
- One topic per page; links use plain `<a href>` so crawlers can follow them.
- Do not stuff keywords, and do not put claims in the hidden fallback that the app does not show. The fallback inside `<app-root>` is a short summary of what the page offers (name, description, links to every tool); it is `inert` and `aria-hidden`, and Angular removes it at start-up.
- Images used for sharing: `og-image.png` at 1200x630, under 300 KB.
- Keep `robots.txt` open to all crawlers (public, privacy-friendly content) and closed to `/api/`.

## Checking after deploy

- `curl -s https://<site>/json | head -50` shows the tool-specific title and text without running JavaScript.
- Validate JSON-LD with a structured-data testing tool; open Graph with a share debugger; fetch `/llms.txt`, `/sitemap.xml`, `/robots.txt`.
- Report what was and was not checked.
