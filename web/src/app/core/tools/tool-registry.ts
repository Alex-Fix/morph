export interface ToolInfo {
  id: string;
  name: string;
  group: 'Data' | 'Images' | 'Documents' | 'Media' | 'Utilities';
  description: string;
  glyph: string;
  color: string;
  ready: boolean;
}

/** Metadata only. Tool code is lazy-loaded through app.routes.ts. */
export const TOOLS: readonly ToolInfo[] = [
  { id: 'json', name: 'JSON formatter', group: 'Data', glyph: '{ }', color: '#0064d2', ready: true, description: 'Pretty-print or minify JSON and catch syntax errors as you type.' },
  { id: 'csv', name: 'CSV viewer', group: 'Data', glyph: 'CSV', color: '#1e7f3e', ready: true, description: 'Open a large CSV as a sortable, searchable table.' },
  { id: 'image', name: 'Image converter', group: 'Images', glyph: 'IMG', color: '#7a3fc9', ready: true, description: 'Convert between PNG, JPEG and WebP, right in your browser.' },
  { id: 'pdf', name: 'PDF merge & split', group: 'Documents', glyph: 'PDF', color: '#c62d3b', ready: true, description: 'Merge several PDFs into one, or pull pages and ranges out into new files.' },
  { id: 'video', name: 'Video converter', group: 'Media', glyph: 'MP4', color: '#00757f', ready: true, description: 'Change the format or size of a video with ffmpeg.' },
  { id: 'hash', name: 'Hash, Base64 & JWT', group: 'Utilities', glyph: '#', color: '#b25e00', ready: true, description: 'SHA hashes of text or files, Base64 and URL encoding, and a JWT decoder.' },
  { id: 'qr', name: 'QR code', group: 'Utilities', glyph: 'QR', color: '#3a3a3c', ready: true, description: 'Turn text or a link into a QR code you can save as PNG or SVG.' },
];

export const GROUPS = ['Data', 'Images', 'Documents', 'Media', 'Utilities'] as const;
