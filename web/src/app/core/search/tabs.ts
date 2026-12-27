/** The tabs of the tools that job links can open: fixed name, and the English text on its button (the i18n key). */
export const TABS = {
  pdf: { merge: 'Merge', split: 'Split', organize: 'Pages', arrange: 'Arrange', compress: 'Compress', sign: 'Sign', redact: 'Redact', fill: 'Fill form', text: 'Text & images' },
  photo: { resize: 'Resize & compress', strip: 'Remove metadata', pdf: 'Images to PDF', ocr: 'Image to text (OCR)' },
  imgedit: { edit: 'Crop & rotate', icons: 'Icon pack', compare: 'Compare' },
  video: { convert: 'Convert', trim: 'Trim' },
  audio: { convert: 'Convert', transcribe: 'Transcribe', notes: 'Notes' },
  docs: { docx: 'Word to HTML', wordpdf: 'Word to PDF', markdown: 'Markdown to HTML', csvjson: 'CSV ⇄ JSON' },
  archive: { open: 'Open an archive', create: 'Create an archive' },
  sheet: { open: 'Open a spreadsheet', create: 'CSV to .xlsx' },
  utils: { units: 'Units', password: 'Password', bases: 'Number bases', lorem: 'Lorem ipsum' },
} as const satisfies Readonly<Record<string, Readonly<Record<string, string>>>>;

export type TabTool = keyof typeof TABS;
/** The tab names of one tool; the tool pages use this as their mode type. */
export type Tab<T extends TabTool> = keyof (typeof TABS)[T] & string;

/** The tabs of a tool in the order they are shown. */
export function tabList<T extends TabTool>(tool: T): readonly { id: Tab<T>; label: string }[] {
  return Object.entries(TABS[tool]).map(([id, label]) => ({ id: id as Tab<T>, label }));
}

/** The tab with this name, or none. For a name that comes from the address or with a file: it is only compared, and anything else is ignored. */
export function knownTab<T extends TabTool>(tool: T, name: unknown): Tab<T> | undefined {
  return tabList(tool).find((t) => t.id === name)?.id;
}

/** The button texts of a tool's tabs, or none for a tool without a tab list. */
export function tabLabels(tool: string): string[] {
  return Object.hasOwn(TABS, tool) ? tabList(tool as TabTool).map((t) => t.label) : [];
}
