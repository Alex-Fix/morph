// Pure helpers for search and AI-agent discoverability. Used by scripts/seo.mjs after the build,
// and checked against the app's own copy of the wording in src/app/core/seo/seo-text.ts.

export const SITE_NAME = 'Morph';
export const HOME_TITLE = 'Morph: private tools for files, PDFs, images and code';
export const HOME_DESCRIPTION = 'Private browser tools: convert images, video and PDFs, format JSON, hash, QR and more. Everything runs on your device.';
export const PRIVACY_TITLE = 'Privacy | Morph';
export const PRIVACY_DESCRIPTION = 'Morph processes files on your device and never uploads them. See exactly what anonymous statistics are shared and how to switch them off.';
export const FEEDBACK_TITLE = 'Feedback | Morph';
export const FEEDBACK_DESCRIPTION = 'Report a bug or ask for a new tool or feature in Morph. Your message is stored on our server; no files or tool inputs are attached.';
export const OFFLINE_TITLE = 'Offline use | Morph';
export const OFFLINE_DESCRIPTION = 'Use Morph without a connection: save every tool on this device, see what is stored and clear it. Nothing leaves your device.';
export const GUIDE_TITLE = 'Guide | Morph';
export const LICENCES_TITLE = 'Licences | Morph';
export const LICENCES_DESCRIPTION = 'The software, models and fonts that Morph uses, with the licence, the licence text and the source code of each part.';
export const SHORTCUTS_TITLE = 'Keyboard shortcuts | Morph';
export const SHORTCUTS_DESCRIPTION = 'Every keyboard shortcut in Morph: quick open with Ctrl+K, closing dialogs, the tour, the Markdown editor and the CSV editor.';
export const GUIDE_DESCRIPTION = 'A short hands-on tour of Morph: find a tool, convert a file, pin favorites, use it offline, install it and see what is shared.';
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

/** The schema.org category of each group in tool-registry.ts (seo.spec.ts fails when a group is missing). */
export const CATEGORIES = {
  'Photos and images': 'MultimediaApplication',
  'PDF and documents': 'UtilitiesApplication',
  'Video and audio': 'MultimediaApplication',
  Everyday: 'UtilitiesApplication',
  Developer: 'DeveloperApplication',
};
export const category = (group) => CATEGORIES[group] ?? 'UtilitiesApplication';

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonForHtml = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

/** Joins the site origin and a path. Returns null when the origin is unknown. */
export function absolute(site, path) {
  if (!site) return null;
  return site.replace(/\/+$/, '') + (path.startsWith('/') ? path : `/${path}`);
}

export function jsonLdHome(tools, site, lang = 'en', description = HOME_DESCRIPTION) {
  const prefix = lang === 'en' ? '' : `/${lang}`;
  const home = absolute(site, prefix + '/');
  const ready = tools.filter((t) => t.ready);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: SITE_NAME, description, inLanguage: lang, ...(home ? { url: home } : {}) },
      {
        '@type': 'WebApplication', name: SITE_NAME, description, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any',
        browserRequirements: 'Requires JavaScript', isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        featureList: ready.map((t) => t.name), ...(home ? { url: home } : {}),
      },
      {
        '@type': 'ItemList', name: 'Morph tools',
        itemListElement: ready.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, ...(site ? { url: absolute(site, `${prefix}/${t.id}`) } : {}) })),
      },
    ],
  };
}

export function jsonLdTool(tool, site, lang = 'en', description = seoDescription(tool.description)) {
  const prefix = lang === 'en' ? '' : `/${lang}`;
  const url = absolute(site, `${prefix}/${tool.id}`);
  const home = absolute(site, prefix + '/');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication', name: tool.name, description, inLanguage: lang, applicationCategory: category(tool.group), operatingSystem: 'Any',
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

const EN_UI = { allTools: 'All Morph tools', privacy: 'Privacy', tools: 'All tools', runs: 'Morph runs in your browser. Your files and text are processed on your device and are never uploaded.' };

function fallbackHome(tools, description = HOME_DESCRIPTION, ui = EN_UI, px = '') {
  const items = tools.filter((t) => t.ready).map((t) => `<li><a href="${px}/${esc(t.id)}">${esc(t.name)}</a>: ${esc(t.description)}</li>`).join('');
  return `<h1>Morph</h1><p>${esc(description)}</p><h2>${esc(ui.tools)}</h2><ul>${items}</ul><p><a href="${px}/privacy">${esc(ui.privacy)}</a></p>`;
}

function fallbackTool(t, ui = EN_UI, px = '') {
  return `<h1>${esc(t.name)}</h1><p>${esc(t.description)}</p><p>${esc(ui.runs)}</p><p><a href="${px}/">${esc(ui.allTools)}</a> · <a href="${px}/privacy">${esc(ui.privacy)}</a></p>`;
}

function fallbackPage(heading, description, ui = EN_UI, px = '') {
  return `<h1>${esc(heading)}</h1><p>${esc(description)}</p><p><a href="${px}/">${esc(ui.allTools)}</a></p>`;
}

const HIDE = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap" inert aria-hidden="true';

/**
 * Builds one static HTML page from the app's index.html.
 * page: { kind: 'home' | 'tool' | 'privacy' | 'feedback' | 'guide' | 'offline' | 'shortcuts' | 'licences', tool?, tools, site, ogImage }
 */
export function renderPage(template, page) {
  const { kind, site } = page;
  // `lang` is { code, data } for a translated page (data is core/seo/lang/<code>.json); `langs` lists every language code so alternates can be linked.
  const code = page.lang?.code ?? 'en';
  const data = page.lang?.data;
  const px = code === 'en' ? '' : `/${code}`;
  const tr = (t) => (data?.tools?.[t.id] ? { ...t, name: data.tools[t.id].name, description: data.tools[t.id].description } : t);
  const tools = page.tools.map(tr);
  const tool = page.tool ? tr(page.tool) : undefined;
  const base = kind === 'home' ? '/' : kind === 'tool' ? `/${tool.id}` : `/${kind}`;
  const path = px + (px && base === '/' ? '/' : base);
  const ui = data?.ui ?? EN_UI;
  const english = {
    home: [HOME_TITLE, HOME_DESCRIPTION, 'Morph'], privacy: [PRIVACY_TITLE, PRIVACY_DESCRIPTION, 'Privacy'], feedback: [FEEDBACK_TITLE, FEEDBACK_DESCRIPTION, 'Feedback'],
    guide: [GUIDE_TITLE, GUIDE_DESCRIPTION, 'Guide'], offline: [OFFLINE_TITLE, OFFLINE_DESCRIPTION, 'Offline use'], shortcuts: [SHORTCUTS_TITLE, SHORTCUTS_DESCRIPTION, 'Keyboard shortcuts'],
    licences: [LICENCES_TITLE, LICENCES_DESCRIPTION, 'Licences'],
  };
  let title, description, heading;
  if (kind === 'tool') {
    title = data ? `${tool.name} ${data.titleSuffix} | ${SITE_NAME}` : seoTitle(tool.name);
    description = data ? (tool.description.length + data.tail.length <= 160 ? tool.description + data.tail : tool.description) : seoDescription(tool.description);
    heading = tool.name;
  } else if (data) {
    const pg = data.pages[kind];
    title = pg.title; description = pg.description; heading = kind === 'home' ? 'Morph' : pg.title.replace(/ \| Morph$/, '');
  } else {
    [title, description, heading] = english[kind];
  }
  const url = absolute(site, path);
  const image = site ? absolute(site, '/og-image.png') : null;
  const ld = kind === 'home' ? jsonLdHome(tools, site, code, description) : kind === 'tool' ? jsonLdTool(tool, site, code, description) : null;
  const fallback = kind === 'home' ? fallbackHome(tools, description, ui, px) : kind === 'tool' ? fallbackTool(tool, ui, px) : fallbackPage(heading, description, ui, px);
  const codes = ['en', ...(page.langs ?? [])];
  const alt = (c) => absolute(site, (c === 'en' ? '' : `/${c}`) + (base === '/' ? '/' : base));
  const alternates = site && page.langs?.length
    ? [...codes.map((c) => `<link rel="alternate" hreflang="${c}" href="${esc(alt(c))}" />`), `<link rel="alternate" hreflang="x-default" href="${esc(alt('en'))}" />`]
    : [];

  const head = [
    `<meta name="description" content="${esc(description)}" />`,
    url ? `<link rel="canonical" href="${esc(url)}" />` : '',
    ...alternates,
    `<meta property="og:type" content="website" />`,
    data ? `<meta property="og:locale" content="${data.ogLocale}" />` : '',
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
    .replace('<html lang="en"', () => `<html lang="${code}"`)
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/\s*<meta name="description"[^>]*>/, () => '');
  if (!html.includes('</head>') || !html.includes('<app-root></app-root>')) throw new Error('index.html has an unexpected shape');
  // Replacer functions, so a "$&" or "$'" inside the text is not treated as a replacement pattern.
  html = html.replace('</head>', () => `    ${head}\n  </head>`);
  html = html.replace('<app-root></app-root>', () => `<app-root><div style="${HIDE}">${fallback}</div></app-root>`);
  return html;
}

export function sitemapXml(tools, site, langs = []) {
  if (!site) return null;
  const urls = ['/', ...tools.filter((t) => t.ready).map((t) => `/${t.id}`), '/guide', '/offline', '/shortcuts', '/privacy', '/licences'];
  const codes = ['en', ...langs];
  const at = (code, u) => absolute(site, (code === 'en' ? '' : `/${code}`) + (u === '/' && code !== 'en' ? '/' : u));
  const body = urls.flatMap((u) => codes.map((c) => {
    const links = langs.length ? '\n' + [...codes.map((x) => `    <xhtml:link rel="alternate" hreflang="${x}" href="${esc(at(x, u))}"/>`), `    <xhtml:link rel="alternate" hreflang="x-default" href="${esc(at('en', u))}"/>`].join('\n') + '\n  ' : '';
    return `  <url><loc>${esc(at(c, u))}</loc>${links}</url>`;
  })).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${body}\n</urlset>\n`;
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
  return `# Morph\n\n> ${HOME_DESCRIPTION} Morph is a free web app. Files and text are processed in the browser and are never uploaded.\n\n${sections}\n\n## About\n\n- [Guide](${link('/guide')}): a short tour of finding a tool, converting a file, pinning favorites, offline use and installing.\n- [Offline use](${link('/offline')}): save every tool on the device so Morph works without a connection.\n- [Privacy](${link('/privacy')}): what is and is not shared. Only anonymous usage statistics are shared (tool, file type, size, result, time zone, language, app version, a random install ID and a short sanitized error message when something fails), never file names or content, and users can switch them off.\n- [Licences](${link('/licences')}): the software, models and fonts Morph uses, with licence texts and source code.\n- [Full description for language models](${link('/llms-full.txt')}): every tool with details.\n`;
}

export function llmsFullTxt(tools, site) {
  const link = (p) => absolute(site, p) ?? p;
  const ready = tools.filter((t) => t.ready);
  const body = ready.map((t) => `## ${t.name}\n\nURL: ${link('/' + t.id)}\nCategory: ${t.group}\n\n${t.description}\n\nRuns entirely in the browser. No upload, no account, free.`).join('\n\n');
  return `# Morph: all tools\n\n> ${HOME_DESCRIPTION}\n\n${body}\n`;
}
