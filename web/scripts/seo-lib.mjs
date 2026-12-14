// Pure helpers for search and AI-agent discoverability. Used by scripts/seo.mjs after the build,
// and checked against the app's own copy of the wording in src/app/core/seo/seo-text.ts.

export const SITE_NAME = 'Morph';
export const HOME_TITLE = 'Morph: private tools for files, PDFs, images and code';
export const HOME_DESCRIPTION = 'Private browser tools: convert images, video and PDFs, format JSON, hash, QR and more. Everything runs on your device.';
export const PRIVACY_TITLE = 'Privacy | Morph';
export const PRIVACY_DESCRIPTION = 'Morph processes files on your device and never uploads them. See exactly what anonymous statistics are shared and how to switch them off.';
export const FEEDBACK_TITLE = 'Feedback | Morph';
export const FEEDBACK_DESCRIPTION = 'Report a bug or ask for a new tool or feature in Morph. Your message is stored on our server; no files or tool inputs are attached.';
<<<<<<< HEAD
export const GUIDE_TITLE = 'Guide | Morph';
export const GUIDE_DESCRIPTION = 'A short hands-on tour of Morph: find a tool, convert a file, pin favorites, use it offline, install it and see what is shared.';
=======
>>>>>>> origin/main
const TAIL = ' Runs in your browser; nothing is uploaded.';

/** Number of tool entries in the registry source, so the build can fail when the parser misses one. */
export function countToolLines(source) {
  return source.split('\n').filter((l) => /^\s*\{\s*id:\s*'/.test(l)).length;
}

/** Reads the tool list out of tool-registry.ts without compiling TypeScript. */
export function parseTools(source) {
  const tools = [];
  const unescape = (s) => s.replace(/\\(.)/g, '$1');
  const field = (line, name) => new RegExp(`\\b${name}:\\s*'((?:[^'\\\\]|\\\\.)*)'`).exec(line)?.[1];
  for (const line of source.split('\n')) {
    if (!/^\s*\{\s*id:\s*'/.test(line)) continue; // one tool per line
    const id = field(line, 'id'), name = field(line, 'name'), group = field(line, 'group'), description = field(line, 'description');
    const bare = line.replace(/'(?:[^'\\]|\\.)*'/g, "''"); // so text inside a description cannot look like a field
    if (id && name && group && description) tools.push({ id, name: unescape(name), group, description: unescape(description), ready: /\bready:\s*true\b/.test(bare) });
  }
  return tools;
}

export const seoTitle = (name) => `${name} online, free and private | ${SITE_NAME}`;
export const seoDescription = (description) => (description.length + TAIL.length <= 160 ? description + TAIL : description);

export function category(group) {
  return group === 'Developer' ? 'DeveloperApplication' : group === 'Images' || group === 'Media' ? 'MultimediaApplication' : 'UtilitiesApplication';
}

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonForHtml = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

/** Joins the site origin and a path. Returns null when the origin is unknown. */
export function absolute(site, path) {
  if (!site) return null;
  return site.replace(/\/+$/, '') + (path.startsWith('/') ? path : `/${path}`);
}

export function jsonLdHome(tools, site) {
  const home = absolute(site, '/');
  const ready = tools.filter((t) => t.ready);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: SITE_NAME, description: HOME_DESCRIPTION, inLanguage: 'en', ...(home ? { url: home } : {}) },
      {
        '@type': 'WebApplication', name: SITE_NAME, description: HOME_DESCRIPTION, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        featureList: ready.map((t) => t.name), ...(home ? { url: home } : {}),
      },
      {
        '@type': 'ItemList', name: 'Morph tools',
        itemListElement: ready.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, ...(site ? { url: absolute(site, `/${t.id}`) } : {}) })),
      },
    ],
  };
}

export function jsonLdTool(tool, site) {
  const url = absolute(site, `/${tool.id}`);
  const home = absolute(site, '/');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication', name: tool.name, description: seoDescription(tool.description), applicationCategory: category(tool.group), operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        ...(url ? { url } : {}),
      },
      // A breadcrumb needs absolute addresses, so it is only written when the site address is known.
      ...(url && home
        ? [{ '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: SITE_NAME, item: home }, { '@type': 'ListItem', position: 2, name: tool.name, item: url }] }]
        : []),
    ],
  };
}

function fallbackHome(tools) {
  const items = tools.filter((t) => t.ready).map((t) => `<li><a href="/${esc(t.id)}">${esc(t.name)}</a>: ${esc(t.description)}</li>`).join('');
  return `<h1>Morph</h1><p>${esc(HOME_DESCRIPTION)}</p><h2>All tools</h2><ul>${items}</ul><p><a href="/privacy">Privacy</a></p>`;
}

function fallbackTool(t) {
  return `<h1>${esc(t.name)}</h1><p>${esc(t.description)}</p><p>${esc(SITE_NAME)} runs in your browser. Your files and text are processed on your device and are never uploaded.</p><p><a href="/">All Morph tools</a> · <a href="/privacy">Privacy</a></p>`;
}

function fallbackPrivacy() {
  return `<h1>Privacy</h1><p>${esc(PRIVACY_DESCRIPTION)}</p><p><a href="/">All Morph tools</a></p>`;
}

function fallbackFeedback() {
  return `<h1>Feedback</h1><p>${esc(FEEDBACK_DESCRIPTION)}</p><p><a href="/">All Morph tools</a></p>`;
}

<<<<<<< HEAD
function fallbackGuide() {
  return `<h1>Guide</h1><p>${esc(GUIDE_DESCRIPTION)}</p><p><a href="/">All Morph tools</a></p>`;
}

=======
>>>>>>> origin/main
const HIDE = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap" inert aria-hidden="true';

/**
 * Builds one static HTML page from the app's index.html.
<<<<<<< HEAD
 * page: { kind: 'home' | 'tool' | 'privacy' | 'feedback' | 'guide', tool?, tools, site, ogImage }
 */
export function renderPage(template, page) {
  const { kind, tool, tools, site } = page;
  const path = kind === 'home' ? '/' : kind === 'privacy' ? '/privacy' : kind === 'feedback' ? '/feedback' : kind === 'guide' ? '/guide' : `/${tool.id}`;
  const title = kind === 'home' ? HOME_TITLE : kind === 'privacy' ? PRIVACY_TITLE : kind === 'feedback' ? FEEDBACK_TITLE : kind === 'guide' ? GUIDE_TITLE : seoTitle(tool.name);
  const description = kind === 'home' ? HOME_DESCRIPTION : kind === 'privacy' ? PRIVACY_DESCRIPTION : kind === 'feedback' ? FEEDBACK_DESCRIPTION : kind === 'guide' ? GUIDE_DESCRIPTION : seoDescription(tool.description);
  const url = absolute(site, path);
  const image = site ? absolute(site, '/og-image.png') : null;
  const ld = kind === 'home' ? jsonLdHome(tools, site) : kind === 'tool' ? jsonLdTool(tool, site) : null;
  const fallback = kind === 'home' ? fallbackHome(tools) : kind === 'tool' ? fallbackTool(tool) : kind === 'feedback' ? fallbackFeedback() : kind === 'guide' ? fallbackGuide() : fallbackPrivacy();
=======
 * page: { kind: 'home' | 'tool' | 'privacy' | 'feedback', tool?, tools, site, ogImage }
 */
export function renderPage(template, page) {
  const { kind, tool, tools, site } = page;
  const path = kind === 'home' ? '/' : kind === 'privacy' ? '/privacy' : kind === 'feedback' ? '/feedback' : `/${tool.id}`;
  const title = kind === 'home' ? HOME_TITLE : kind === 'privacy' ? PRIVACY_TITLE : kind === 'feedback' ? FEEDBACK_TITLE : seoTitle(tool.name);
  const description = kind === 'home' ? HOME_DESCRIPTION : kind === 'privacy' ? PRIVACY_DESCRIPTION : kind === 'feedback' ? FEEDBACK_DESCRIPTION : seoDescription(tool.description);
  const url = absolute(site, path);
  const image = site ? absolute(site, '/og-image.png') : null;
  const ld = kind === 'home' ? jsonLdHome(tools, site) : kind === 'tool' ? jsonLdTool(tool, site) : null;
  const fallback = kind === 'home' ? fallbackHome(tools) : kind === 'tool' ? fallbackTool(tool) : kind === 'feedback' ? fallbackFeedback() : fallbackPrivacy();
>>>>>>> origin/main

  const head = [
    `<meta name="description" content="${esc(description)}" />`,
    url ? `<link rel="canonical" href="${esc(url)}" />` : '',
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    url ? `<meta property="og:url" content="${esc(url)}" />` : '',
    image ? `<meta property="og:image" content="${esc(image)}" />` : '',
    image ? `<meta property="og:image:width" content="1200" />` : '',
    image ? `<meta property="og:image:height" content="630" />` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    image ? `<meta name="twitter:image" content="${esc(image)}" />` : '',
    ld ? `<script type="application/ld+json">${jsonForHtml(ld)}</script>` : '',
  ].filter(Boolean).join('\n    ');

  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/\s*<meta name="description"[^>]*>/, () => '');
  if (!html.includes('</head>') || !html.includes('<app-root></app-root>')) throw new Error('index.html has an unexpected shape');
  // Replacer functions, so a "$&" or "$'" inside the text is not treated as a replacement pattern.
  html = html.replace('</head>', () => `    ${head}\n  </head>`);
  html = html.replace('<app-root></app-root>', () => `<app-root><div style="${HIDE}">${fallback}</div></app-root>`);
  return html;
}

export function sitemapXml(tools, site) {
  if (!site) return null;
  const urls = ['/', ...tools.filter((t) => t.ready).map((t) => `/${t.id}`), '/privacy'];
  const body = urls.map((u) => `  <url><loc>${esc(absolute(site, u))}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

/** The page nginx serves with a 404 status for unknown addresses. Plain HTML, so it needs no script. */
export function notFoundHtml() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page not found · ${SITE_NAME}</title>
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any">
<style>
:root { color-scheme: light dark; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; box-sizing: border-box; font: 17px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: Canvas; color: CanvasText; }
main { max-width: 32rem; text-align: center; }
h1 { margin: 0 0 8px; font-size: 28px; letter-spacing: -0.5px; }
p { margin: 0 0 20px; opacity: 0.8; }
a { display: inline-block; padding: 12px 20px; border-radius: 10px; background: LinkText; color: Canvas; font-weight: 600; text-decoration: none; }
a:focus-visible { outline: 3px solid CanvasText; outline-offset: 3px; }
</style>
</head>
<body>
<main>
<h1>This page does not exist</h1>
<p>The address may be mistyped, or the page has moved. Every ${SITE_NAME} tool runs in your browser and is listed on the home page.</p>
<a href="/">See all tools</a>
</main>
</body>
</html>
`;
}

export function robotsTxt(site) {
  return `User-agent: *\nAllow: /\nDisallow: /api/\n${site ? `\nSitemap: ${absolute(site, '/sitemap.xml')}\n` : ''}`;
}

/** llms.txt follows the llmstxt.org layout: title, summary, then link lists. */
export function llmsTxt(tools, site) {
  const link = (p) => absolute(site, p) ?? p;
  const ready = tools.filter((t) => t.ready);
  const groups = [...new Set(ready.map((t) => t.group))];
  const sections = groups.map((g) => `## ${g}\n\n${ready.filter((t) => t.group === g).map((t) => `- [${t.name}](${link('/' + t.id)}): ${t.description}`).join('\n')}`).join('\n\n');
  return `# Morph\n\n> ${HOME_DESCRIPTION} Morph is a free web app. Files and text are processed in the browser and are never uploaded.\n\n${sections}\n\n## About\n\n- [Privacy](${link('/privacy')}): what is and is not shared. Only anonymous usage statistics are shared (tool, file type, size, result, time zone, language, app version, a random install ID and a short sanitized error message when something fails), never file names or content, and users can switch them off.\n- [Full description for language models](${link('/llms-full.txt')}): every tool with details.\n`;
}

export function llmsFullTxt(tools, site) {
  const link = (p) => absolute(site, p) ?? p;
  const ready = tools.filter((t) => t.ready);
  const body = ready.map((t) => `## ${t.name}\n\nURL: ${link('/' + t.id)}\nCategory: ${t.group}\n\n${t.description}\n\nRuns entirely in the browser. No upload, no account, free.`).join('\n\n');
  return `# Morph: all tools\n\n> ${HOME_DESCRIPTION}\n\n${body}\n`;
}
