/** What people come to do. In menu and home page order: everyday jobs first, developer tools last. */
export const GROUPS = ['Photos and images', 'PDF and documents', 'Video and audio', 'Everyday', 'Developer'] as const;

export interface ToolInfo {
  id: string;
  name: string;
  group: (typeof GROUPS)[number];
  description: string;
  glyph: string;
  color: string;
  ready: boolean;
}

/**
 * Metadata only. Tool code is lazy-loaded through app.routes.ts. The order is the order everywhere: menu, home, search ties, offline page, extension.
 * Each tool stays on one line (scripts/seo-lib.mjs reads it). A tool with job links is named after its first tab only, so its name never hides a job link
 * (docs/design/2026-12-23-tool-names-and-groups.md).
 */
export const TOOLS: readonly ToolInfo[] = [
  { id: 'photo', name: 'Resize a photo', group: 'Photos and images', glyph: 'Px', color: '#a0408c', ready: true, description: 'Make a photo smaller for e-mail. Also removes hidden location data, turns photos into one PDF and copies the text out of a picture.' },
  { id: 'image', name: 'Convert an image', group: 'Photos and images', glyph: 'IMG', color: '#7a3fc9', ready: true, description: 'Change a picture to JPG, PNG or WebP, for example a PNG screenshot to JPG.' },
  { id: 'imgedit', name: 'Crop or rotate an image', group: 'Photos and images', glyph: 'Ed', color: '#b0452f', ready: true, description: 'Crop, rotate or flip a picture. Also makes website icons (favicons) and compares two pictures.' },
  { id: 'bgremove', name: 'Remove background', group: 'Photos and images', glyph: 'BG', color: '#2a7f9e', ready: true, description: 'Cut out a person or product and save it with a transparent, blurred or colored background. The AI model runs on this device.' },
  { id: 'batch', name: 'Convert many images', group: 'Photos and images', glyph: 'ZIP', color: '#7d5ba6', ready: true, description: 'Convert and shrink up to 200 pictures at once and get them back as one ZIP file.' },
  { id: 'svg', name: 'Make an SVG smaller', group: 'Photos and images', glyph: 'SVG', color: '#bf5200', ready: true, description: 'Make an SVG logo or drawing smaller by removing hidden editor data, and compare it with the original.' },
  { id: 'pdf', name: 'PDF tools', group: 'PDF and documents', glyph: 'PDF', color: '#c62d3b', ready: true, description: 'Merge, split, sign or shrink a PDF, fill in a form, black out text, reorder pages, or save pages as text or pictures.' },
  { id: 'docs', name: 'Convert a Word file', group: 'PDF and documents', glyph: 'Doc', color: '#3f6fb5', ready: true, description: 'Turn a Word file (.docx) into a PDF or a web page (HTML). Also turns Markdown into HTML and converts between CSV and JSON.' },
  { id: 'topdf', name: 'Text to PDF', group: 'PDF and documents', glyph: 'TXT', color: '#c0392b', ready: true, description: 'Paste text or notes and save them as a clean PDF, with your choice of page size, font and page numbers. Markdown works too.' },
  { id: 'sheet', name: 'Convert an Excel file', group: 'PDF and documents', glyph: 'XLS', color: '#1d7a46', ready: true, description: 'Open an Excel (.xlsx) or OpenDocument (.ods) file and save a sheet as CSV or JSON, or turn a CSV file into Excel.' },
  { id: 'csv', name: 'Edit a CSV file', group: 'PDF and documents', glyph: 'CSV', color: '#1e7f3e', ready: true, description: 'Open a large CSV file as a table. Sort and search it, change cells, rows and columns, then download it.' },
  { id: 'archive', name: 'ZIP files', group: 'PDF and documents', glyph: 'TAR', color: '#8a5a2b', ready: true, description: 'Open a ZIP file and take files out, or pack your own files into one. Opens TAR, TAR.GZ and GZ files too.' },
  { id: 'markdown', name: 'Markdown editor', group: 'PDF and documents', glyph: 'MD', color: '#4b5563', ready: true, description: 'Write formatted text in Markdown with a live preview, save it as .md or HTML, or turn HTML back into Markdown.' },
  { id: 'video', name: 'Convert a video', group: 'Video and audio', glyph: 'MP4', color: '#00757f', ready: true, description: 'Change a video to MP4, WebM or GIF, make it smaller, or trim it to the part you want.' },
  { id: 'audio', name: 'Convert audio', group: 'Video and audio', glyph: 'MP3', color: '#0f7a6c', ready: true, description: 'Turn a sound file into MP3, M4A, OGG, FLAC or WAV, trim it, take the sound out of a video, turn speech into text, or write down the notes of a melody or a piano.' },
  { id: 'subtitles', name: 'Fix or convert subtitles', group: 'Video and audio', glyph: 'SRT', color: '#2f7d6d', ready: true, description: 'Fix subtitles that run early or late, convert them between SRT, WebVTT and ASS, and edit the lines.' },
  { id: 'utils', name: 'Unit converter', group: 'Everyday', glyph: 'Ut', color: '#8a6d1d', ready: true, description: 'Convert miles to kilometers, pounds to kilograms and other units. Also makes strong passwords, changes number bases and creates placeholder text.' },
  { id: 'qr', name: 'Make a QR code', group: 'Everyday', glyph: 'QR', color: '#636366', ready: true, description: 'Turn a link or text into a QR code to scan with a phone. Save it as PNG or SVG.' },
  { id: 'text', name: 'Compare or count text', group: 'Everyday', glyph: 'Tx', color: '#2f6f4f', ready: true, description: 'See what changed between two texts, count words, or change upper and lower case. Also tests regular expressions and shows hidden characters.' },
  { id: 'crypto', name: 'Encrypt text and get 2FA codes', group: 'Everyday', glyph: 'Key', color: '#546e7a', ready: true, description: 'Lock text with a password, get 2FA sign-in codes (TOTP), check a download against its checksum, or read a certificate.' },
  { id: 'json', name: 'JSON formatter', group: 'Developer', glyph: '{ }', color: '#0064d2', ready: true, description: 'Pretty-print or minify JSON and catch syntax errors as you type.' },
  { id: 'data', name: 'Data format converter', group: 'Developer', glyph: '⇄', color: '#3949ab', ready: true, description: 'Convert between JSON, YAML, TOML, XML and CSV, with options for indent, delimiter and XML attributes.' },
  { id: 'yaml', name: 'YAML to JSON and back', group: 'Developer', glyph: 'YML', color: '#4a5bd0', ready: true, description: 'Convert YAML to JSON and back, with clear errors that point to the line.' },
  { id: 'format', name: 'JSON diff and SQL formatter', group: 'Developer', glyph: 'SQL', color: '#00796b', ready: true, description: 'Compare two JSON documents, and tidy up SQL, HTML and CSS.' },
  { id: 'query', name: 'JSON query', group: 'Developer', glyph: 'jq', color: '#6d4c41', ready: true, description: 'Try JSONPath (RFC 9535) and jq queries on your JSON, with examples, and copy the result.' },
  { id: 'types', name: 'JSON to code types', group: 'Developer', glyph: 'TS', color: '#2b6cb0', ready: true, description: 'Generate TypeScript, C#, Go, Python, Java, Kotlin, Rust or JSON Schema types from a sample of JSON.' },
  { id: 'hash', name: 'Hash, Base64 & JWT', group: 'Developer', glyph: '#', color: '#b25e00', ready: true, description: 'SHA hashes of text or files, Base64 and URL encoding, and a JWT decoder to read a token you already have.' },
  { id: 'encode', name: 'Encode and decode text', group: 'Developer', glyph: '%', color: '#6b4fa3', ready: true, description: 'URL, HTML entity, Unicode escape and hex encoding and decoding.' },
  { id: 'time', name: 'Timestamps, time zones and cron', group: 'Developer', glyph: 'T', color: '#8e5a00', ready: true, description: 'Convert Unix timestamps and dates, see a time in many time zones, and read what a cron expression means and when it runs next in any time zone.' },
  { id: 'ids', name: 'UUID and ULID generator', group: 'Developer', glyph: 'ID', color: '#0a7ea4', ready: true, description: 'Generate UUID v4 and v7 or ULID identifiers, one or a thousand at a time.' },
  { id: 'gen', name: 'Test data, JWT and cron builder', group: 'Developer', glyph: 'JWT', color: '#6a4c93', ready: true, description: 'Build a new signed test JWT, put together a cron schedule with plain choices, and make fake rows as JSON, CSV or SQL.' },
  { id: 'color', name: 'Color codes and contrast', group: 'Developer', glyph: 'Aa', color: '#c2185b', ready: true, description: 'Convert HEX, RGB, HSL and OKLCH, check text contrast against WCAG (with the closest colors that pass), and pull the main colors out of an image.' },
  { id: 'curl', name: 'curl converter', group: 'Developer', glyph: '>_', color: '#455a64', ready: true, description: 'Turn a curl command into fetch, axios, Python, HTTPie or Go code, or build a request and get the curl command.' },
  { id: 'openapi', name: 'OpenAPI viewer', group: 'Developer', glyph: 'API', color: '#2e7d32', ready: true, description: 'Browse an OpenAPI or Swagger document (JSON or YAML): endpoints, parameters, request and response bodies, schemas and curl examples. Nothing is fetched.' },
  { id: 'datauri', name: 'Image to Base64 (data URI)', group: 'Developer', glyph: 'B64', color: '#00838f', ready: true, description: 'Turn an image into a Base64 data URI with HTML and CSS snippets, or paste a data URI to see the picture and save it.' },
  { id: 'sqlite', name: 'SQLite database viewer', group: 'Developer', glyph: 'DB', color: '#0b6e99', ready: true, description: 'Open a SQLite database file, browse its tables, run SQL, edit rows and export the data as CSV, JSON or a new .db file. It runs on this device.' },
  { id: 'javascript', name: 'JavaScript sandbox', group: 'Developer', glyph: 'JS', color: '#8a6d00', ready: true, description: 'Run JavaScript snippets in your browser tab, in a separate engine with a time limit and a Stop button. No network, nothing saved or uploaded.' },
  { id: 'csharp', name: 'C# sandbox', group: 'Developer', glyph: 'C#', color: '#68217a', ready: true, description: 'Compile and run C# snippets in your browser tab with .NET, a time limit and a Stop button. No network, nothing saved or uploaded.' },
  { id: 'python', name: 'Python sandbox', group: 'Developer', glyph: 'Py', color: '#3b6ea5', ready: true, description: 'Run Python snippets in your browser tab with a time limit and a Stop button. No network, nothing saved or uploaded.' },
];

/** The tools under their group, for the menu and the home page. */
export const TOOLS_BY_GROUP = GROUPS.map((name) => ({ name, tools: TOOLS.filter((t) => t.group === name) }));
