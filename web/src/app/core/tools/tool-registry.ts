export interface ToolInfo {
  id: string;
  name: string;
  group: 'Data' | 'Images' | 'Documents' | 'Media' | 'Utilities' | 'Developer';
  description: string;
  glyph: string;
  color: string;
  ready: boolean;
}

/** Metadata only. Tool code is lazy-loaded through app.routes.ts. */
export const TOOLS: readonly ToolInfo[] = [
  { id: 'json', name: 'JSON formatter', group: 'Data', glyph: '{ }', color: '#0064d2', ready: true, description: 'Pretty-print or minify JSON and catch syntax errors as you type.' },
  { id: 'csv', name: 'CSV viewer and editor', group: 'Data', glyph: 'CSV', color: '#1e7f3e', ready: true, description: 'Open a large CSV as a sortable, searchable table, then edit cells, rows and columns and download it.' },
  { id: 'image', name: 'Image converter', group: 'Images', glyph: 'IMG', color: '#7a3fc9', ready: true, description: 'Convert between PNG, JPEG and WebP, right in your browser.' },
  { id: 'pdf', name: 'PDF merge & split', group: 'Documents', glyph: 'PDF', color: '#c62d3b', ready: true, description: 'Merge several PDFs into one, or pull pages and ranges out into new files.' },
  { id: 'svg', name: 'SVG optimizer', group: 'Images', glyph: 'SVG', color: '#ff7a1a', ready: true, description: 'Make an SVG file smaller by removing editor data, comments and extra digits, and compare it with the original.' },
  { id: 'batch', name: 'Batch image converter', group: 'Images', glyph: 'ZIP', color: '#7d5ba6', ready: true, description: 'Convert and shrink many images at once, then download them together as one ZIP file.' },
  { id: 'markdown', name: 'Markdown editor', group: 'Documents', glyph: 'MD', color: '#4b5563', ready: true, description: 'Write Markdown with a live preview and a toolbar, copy or download it as .md or HTML, and turn HTML back into Markdown.' },
  { id: 'topdf', name: 'Text to PDF', group: 'Documents', glyph: 'TXT', color: '#c0392b', ready: true, description: 'Turn Markdown or plain text into a clean PDF, with page size, font and page numbers.' },
  { id: 'imgedit', name: 'Image editor', group: 'Images', glyph: 'Ed', color: '#b0452f', ready: true, description: 'Crop, rotate and flip an image, make a favicon and app-icon pack, or compare two images.' },
  { id: 'photo', name: 'Image toolkit', group: 'Images', glyph: 'Px', color: '#a0408c', ready: true, description: 'Resize and compress photos, see and remove hidden location and camera data, or combine images into a PDF.' },
  { id: 'docs', name: 'Document converters', group: 'Documents', glyph: 'Doc', color: '#3f6fb5', ready: true, description: 'Turn Word files and Markdown into clean HTML, and convert between CSV and JSON.' },
  { id: 'video', name: 'Video converter', group: 'Media', glyph: 'MP4', color: '#00757f', ready: true, description: 'Change the format or size of a video with ffmpeg.' },
  { id: 'audio', name: 'Audio converter', group: 'Media', glyph: 'MP3', color: '#0f7a6c', ready: true, description: 'Convert audio to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video.' },
  { id: 'crypto', name: 'Crypto helpers', group: 'Utilities', glyph: 'Key', color: '#546e7a', ready: true, description: 'Check a download against its checksum, encrypt text with a password, and read a certificate, certificate request (CSR) or public key.' },
  { id: 'hash', name: 'Hash, Base64 & JWT', group: 'Utilities', glyph: '#', color: '#b25e00', ready: true, description: 'SHA hashes of text or files, Base64 and URL encoding, and a JWT decoder to read a token you already have.' },
  { id: 'qr', name: 'QR code', group: 'Utilities', glyph: 'QR', color: '#636366', ready: true, description: 'Turn text or a link into a QR code you can save as PNG or SVG.' },
  { id: 'ids', name: 'UUID & ULID', group: 'Developer', glyph: 'ID', color: '#0a7ea4', ready: true, description: 'Generate UUID v4 and v7 or ULID identifiers, one or a thousand at a time.' },
  { id: 'time', name: 'Time & cron', group: 'Developer', glyph: 'T', color: '#8e5a00', ready: true, description: 'Convert Unix timestamps and dates, see a time in many time zones, and read what a cron expression means and when it runs next in any time zone.' },
  { id: 'color', name: 'Color', group: 'Developer', glyph: 'Aa', color: '#c2185b', ready: true, description: 'Convert HEX, RGB, HSL and OKLCH, check text contrast against WCAG (with the closest colors that pass), and pull the main colors out of an image.' },
  { id: 'gen', name: 'JWT, cron & mock data', group: 'Developer', glyph: 'JWT', color: '#6a4c93', ready: true, description: 'Build a new signed test JWT, put together a cron schedule with plain choices, and make fake rows as JSON, CSV or SQL.' },
  { id: 'format', name: 'Formatters & JSON diff', group: 'Developer', glyph: 'SQL', color: '#00796b', ready: true, description: 'Compare two JSON documents, and tidy up SQL, HTML and CSS.' },
  { id: 'data', name: 'Data converter', group: 'Data', glyph: '⇄', color: '#3949ab', ready: true, description: 'Convert between JSON, YAML, TOML, XML and CSV, with options for indent, delimiter and XML attributes.' },
  { id: 'query', name: 'JSON query', group: 'Developer', glyph: 'jq', color: '#6d4c41', ready: true, description: 'Try JSONPath (RFC 9535) and jq queries on your JSON, with examples, and copy the result.' },
  { id: 'curl', name: 'curl converter', group: 'Developer', glyph: '>_', color: '#455a64', ready: true, description: 'Turn a curl command into fetch, axios, Python, HTTPie or Go code, or build a request and get the curl command.' },
  { id: 'datauri', name: 'Base64 image (data URI)', group: 'Images', glyph: 'B64', color: '#00838f', ready: true, description: 'Turn an image into a Base64 data URI with HTML and CSS snippets, or paste a data URI to see the picture and save it.' },
  { id: 'openapi', name: 'OpenAPI viewer', group: 'Developer', glyph: 'API', color: '#2e7d32', ready: true, description: 'Browse an OpenAPI or Swagger document (JSON or YAML): endpoints, parameters, request and response bodies, schemas and curl examples. Nothing is fetched.' },
  { id: 'yaml', name: 'YAML ⇄ JSON', group: 'Developer', glyph: 'YML', color: '#4a5bd0', ready: true, description: 'Convert YAML to JSON and back, with clear errors that point to the line.' },
  { id: 'encode', name: 'Encode & decode', group: 'Developer', glyph: '%', color: '#6b4fa3', ready: true, description: 'URL, HTML entity, Unicode escape and hex encoding and decoding.' },
  { id: 'types', name: 'JSON to types', group: 'Developer', glyph: 'TS', color: '#2b6cb0', ready: true, description: 'Generate TypeScript, C#, Go, Python, Java, Kotlin, Rust or JSON Schema types from a sample of JSON.' },
  { id: 'utils', name: 'Everyday utilities', group: 'Utilities', glyph: 'Ut', color: '#8a6d1d', ready: true, description: 'Convert units (length, weight, volume, area, time, pressure, energy, power, angle, fuel economy and more), make a strong password, switch number bases, and generate placeholder text.' },
  { id: 'text', name: 'Text tools', group: 'Utilities', glyph: 'Tx', color: '#2f6f4f', ready: true, description: 'Compare texts, test regular expressions and globs, change case or make slugs, count words with readability, inspect Unicode and invisible characters, make test data, and build tables.' },
];

export const GROUPS = ['Data', 'Images', 'Documents', 'Media', 'Utilities', 'Developer'] as const;
