export interface ToolInfo {
  id: string;
  name: string;
  group: 'Convert' | 'Edit' | 'Inspect' | 'Generate' | 'Secure';
  description: string;
  glyph: string;
  color: string;
  ready: boolean;
}

/** Metadata only. Tool code is lazy-loaded through app.routes.ts. */
export const TOOLS: readonly ToolInfo[] = [
  { id: 'json', name: 'JSON formatter', group: 'Inspect', glyph: '{ }', color: '#0064d2', ready: true, description: 'Pretty-print or minify JSON and catch syntax errors as you type.' },
  { id: 'csv', name: 'CSV viewer and editor', group: 'Edit', glyph: 'CSV', color: '#1e7f3e', ready: true, description: 'Open a large CSV as a sortable, searchable table, then edit cells, rows and columns and download it.' },
  { id: 'image', name: 'Image converter', group: 'Convert', glyph: 'IMG', color: '#7a3fc9', ready: true, description: 'Convert between PNG, JPEG and WebP, right in your browser.' },
  { id: 'pdf', name: 'PDF tools', group: 'Edit', glyph: 'PDF', color: '#c62d3b', ready: true, description: 'Merge, split, reorder, compress, sign and redact PDFs, fill in forms, or extract the text and save pages as PNG or JPEG images. All in your browser.' },
  { id: 'svg', name: 'SVG optimizer', group: 'Edit', glyph: 'SVG', color: '#ff7a1a', ready: true, description: 'Make an SVG file smaller by removing editor data, comments and extra digits, and compare it with the original.' },
  { id: 'batch', name: 'Batch image converter', group: 'Convert', glyph: 'ZIP', color: '#7d5ba6', ready: true, description: 'Convert and shrink many images at once, then download them together as one ZIP file.' },
  { id: 'subtitles', name: 'Subtitles', group: 'Convert', glyph: 'SRT', color: '#2f7d6d', ready: true, description: 'Convert subtitles between SRT, WebVTT and ASS, fix the timing (shift, frame rate, two-point sync), change the text encoding and edit lines.' },
  { id: 'archive', name: 'Archives', group: 'Convert', glyph: 'TAR', color: '#8a5a2b', ready: true, description: 'Open ZIP, TAR, TAR.GZ and GZ archives, see what is inside and extract files, or pack files into a ZIP or TAR.GZ.' },
  { id: 'sheet', name: 'Spreadsheet', group: 'Convert', glyph: 'XLS', color: '#1d7a46', ready: true, description: 'Open .xlsx and .ods files, pick a sheet and save it as CSV or JSON, or turn CSV into an .xlsx file. Nothing is uploaded.' },
  { id: 'sqlite', name: 'SQLite', group: 'Inspect', glyph: 'DB', color: '#0b6e99', ready: true, description: 'Open a SQLite database file, browse its tables, run SQL, edit rows and export the data as CSV, JSON or a new .db file. It runs on this device.' },
  { id: 'javascript', name: 'JavaScript sandbox', group: 'Inspect', glyph: 'JS', color: '#8a6d00', ready: true, description: 'Run JavaScript snippets in your browser tab, in a separate engine with a time limit and a Stop button. No network, nothing saved or uploaded.' },
  { id: 'csharp', name: 'C# sandbox', group: 'Inspect', glyph: 'C#', color: '#68217a', ready: true, description: 'Compile and run C# snippets in your browser tab with .NET, a time limit and a Stop button. No network, nothing saved or uploaded.' },
  { id: 'python', name: 'Python sandbox', group: 'Inspect', glyph: 'Py', color: '#3b6ea5', ready: true, description: 'Run Python snippets in your browser tab with a time limit and a Stop button. No network, nothing saved or uploaded.' },
  { id: 'markdown', name: 'Markdown editor', group: 'Edit', glyph: 'MD', color: '#4b5563', ready: true, description: 'Write Markdown with a live preview and a toolbar, copy or download it as .md or HTML, and turn HTML back into Markdown.' },
  { id: 'topdf', name: 'Text to PDF', group: 'Convert', glyph: 'TXT', color: '#c0392b', ready: true, description: 'Turn Markdown or plain text into a clean PDF, with page size, font and page numbers.' },
  { id: 'bgremove', name: 'Background remover', group: 'Edit', glyph: 'BG', color: '#2a7f9e', ready: true, description: 'Cut the main subject out of a photo with a small AI model that runs on this device. Save a transparent PNG, or fill the background with a color or blur it.' },
  { id: 'imgedit', name: 'Image editor', group: 'Edit', glyph: 'Ed', color: '#b0452f', ready: true, description: 'Crop, rotate and flip an image, make a favicon and app-icon pack, or compare two images.' },
  { id: 'photo', name: 'Image toolkit', group: 'Edit', glyph: 'Px', color: '#a0408c', ready: true, description: 'Resize and compress photos, see and remove hidden location and camera data, combine images into a PDF, or read the text in a picture (OCR).' },
  { id: 'docs', name: 'Document converters', group: 'Convert', glyph: 'Doc', color: '#3f6fb5', ready: true, description: 'Turn Word files into PDF or clean HTML, Markdown into HTML, and convert between CSV and JSON.' },
  { id: 'video', name: 'Video converter', group: 'Convert', glyph: 'MP4', color: '#00757f', ready: true, description: 'Change the format or size of a video, or trim it to keep only one part.' },
  { id: 'audio', name: 'Audio converter', group: 'Convert', glyph: 'MP3', color: '#0f7a6c', ready: true, description: 'Convert audio to MP3, M4A, OGG, FLAC or WAV, trim it, pull the sound out of a video, or turn speech into text with subtitles.' },
  { id: 'crypto', name: 'Crypto helpers', group: 'Secure', glyph: 'Key', color: '#546e7a', ready: true, description: 'Check a download against its checksum, encrypt text with a password, read a certificate, certificate request (CSR) or public key, and make 2FA one-time codes (TOTP).' },
  { id: 'hash', name: 'Hash, Base64 & JWT', group: 'Secure', glyph: '#', color: '#b25e00', ready: true, description: 'SHA hashes of text or files, Base64 and URL encoding, and a JWT decoder to read a token you already have.' },
  { id: 'qr', name: 'QR code', group: 'Generate', glyph: 'QR', color: '#636366', ready: true, description: 'Turn text or a link into a QR code you can save as PNG or SVG.' },
  { id: 'ids', name: 'UUID & ULID', group: 'Generate', glyph: 'ID', color: '#0a7ea4', ready: true, description: 'Generate UUID v4 and v7 or ULID identifiers, one or a thousand at a time.' },
  { id: 'time', name: 'Time & cron', group: 'Inspect', glyph: 'T', color: '#8e5a00', ready: true, description: 'Convert Unix timestamps and dates, see a time in many time zones, and read what a cron expression means and when it runs next in any time zone.' },
  { id: 'color', name: 'Color', group: 'Inspect', glyph: 'Aa', color: '#c2185b', ready: true, description: 'Convert HEX, RGB, HSL and OKLCH, check text contrast against WCAG (with the closest colors that pass), and pull the main colors out of an image.' },
  { id: 'gen', name: 'JWT, cron & mock data', group: 'Generate', glyph: 'JWT', color: '#6a4c93', ready: true, description: 'Build a new signed test JWT, put together a cron schedule with plain choices, and make fake rows as JSON, CSV or SQL.' },
  { id: 'format', name: 'Formatters & JSON diff', group: 'Inspect', glyph: 'SQL', color: '#00796b', ready: true, description: 'Compare two JSON documents, and tidy up SQL, HTML and CSS.' },
  { id: 'data', name: 'Data converter', group: 'Convert', glyph: '⇄', color: '#3949ab', ready: true, description: 'Convert between JSON, YAML, TOML, XML and CSV, with options for indent, delimiter and XML attributes.' },
  { id: 'query', name: 'JSON query', group: 'Inspect', glyph: 'jq', color: '#6d4c41', ready: true, description: 'Try JSONPath (RFC 9535) and jq queries on your JSON, with examples, and copy the result.' },
  { id: 'curl', name: 'curl converter', group: 'Convert', glyph: '>_', color: '#455a64', ready: true, description: 'Turn a curl command into fetch, axios, Python, HTTPie or Go code, or build a request and get the curl command.' },
  { id: 'datauri', name: 'Base64 image (data URI)', group: 'Convert', glyph: 'B64', color: '#00838f', ready: true, description: 'Turn an image into a Base64 data URI with HTML and CSS snippets, or paste a data URI to see the picture and save it.' },
  { id: 'openapi', name: 'OpenAPI viewer', group: 'Inspect', glyph: 'API', color: '#2e7d32', ready: true, description: 'Browse an OpenAPI or Swagger document (JSON or YAML): endpoints, parameters, request and response bodies, schemas and curl examples. Nothing is fetched.' },
  { id: 'yaml', name: 'YAML ⇄ JSON', group: 'Convert', glyph: 'YML', color: '#4a5bd0', ready: true, description: 'Convert YAML to JSON and back, with clear errors that point to the line.' },
  { id: 'encode', name: 'Encode & decode', group: 'Convert', glyph: '%', color: '#6b4fa3', ready: true, description: 'URL, HTML entity, Unicode escape and hex encoding and decoding.' },
  { id: 'types', name: 'JSON to types', group: 'Convert', glyph: 'TS', color: '#2b6cb0', ready: true, description: 'Generate TypeScript, C#, Go, Python, Java, Kotlin, Rust or JSON Schema types from a sample of JSON.' },
  { id: 'utils', name: 'Everyday utilities', group: 'Inspect', glyph: 'Ut', color: '#8a6d1d', ready: true, description: 'Convert units (length, weight, volume, area, time, pressure, energy, power, angle, fuel economy and more), make a strong password, switch number bases, and generate placeholder text.' },
  { id: 'text', name: 'Text tools', group: 'Inspect', glyph: 'Tx', color: '#2f6f4f', ready: true, description: 'Compare texts, test regular expressions and globs, change case or make slugs, count words with readability, inspect Unicode and invisible characters, make test data, and build tables.' },
];

export const GROUPS = ['Convert', 'Edit', 'Inspect', 'Generate', 'Secure'] as const;
