export interface ToolInfo {
  id: string;
  name: string;
  group: 'Data' | 'Images' | 'Documents' | 'Media';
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
  { id: 'pdf-split', name: 'Split PDF', group: 'Documents', glyph: 'PDF', color: '#c62d3b', ready: false, description: 'Pull pages or ranges out into new files.' },
  { id: 'pdf-merge', name: 'Merge PDFs', group: 'Documents', glyph: 'PDF', color: '#c25700', ready: false, description: 'Combine several PDFs into one, in the order you choose.' },
  { id: 'video', name: 'Video converter', group: 'Media', glyph: 'MP4', color: '#00757f', ready: false, description: 'Change the format or size of a video with ffmpeg.' },
];

export const GROUPS = ['Data', 'Images', 'Documents', 'Media'] as const;
