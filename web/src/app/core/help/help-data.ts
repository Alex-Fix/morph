/** Help for one tool: three short steps, and for text tools an example that fills the tool in. The English text is the i18n key. */
export interface ToolHelp {
  readonly steps: readonly [string, string, string];
  /** Example input. Only for tools that take pasted text; handed over like a result sent from another tool. */
  readonly sample?: { readonly text: string; readonly mode?: string };
}

const JSON_SAMPLE = '{"name":"Morph","tags":["json","tools"],"nested":{"a":1,"b":[true,null]},"price":9.5}';

export const HELP: Readonly<Record<string, ToolHelp>> = {
  json: { steps: ['Paste JSON on the left, or choose a file.', 'Pick Pretty or Minify. Mistakes are shown with their place as you type.', 'Copy the result or save it as a file.'], sample: { text: JSON_SAMPLE } },
  csv: { steps: ['Choose a CSV file, or drop one on the page.', 'Click a column heading to sort, or search to find rows.', 'Edit cells, rows and columns, then download the table.'] },
  image: { steps: ['Choose or drop an image (you can also paste one).', 'Pick the format and quality you want.', 'Check the result next to the original, then download it.'] },
  pdf: { steps: ['Choose Merge, Split, Pages, Arrange, Compress, Sign, Redact, Fill form or Text & images, then choose your PDF.', 'Set it up: put files or pages in order, place your signature, cover private parts with black boxes or fill in the fields.', 'Run it, then download the PDF, the text or the page images.'] },
  svg: { steps: ['Choose an SVG file or paste its code.', 'Pick what to remove and how many decimals to keep.', 'Compare before and after, then copy or save the smaller file.'] },
  batch: { steps: ['Choose or drop many images (up to 200).', 'Pick the format, quality and longest side.', 'Convert them all and download one ZIP.'] },
  subtitles: { steps: ['Choose or drop an SRT, WebVTT or ASS file, or paste the text.', 'Pick the new format and fix the timing: shift, frame rate or two-point sync.', 'Check the preview, then copy or download the file.'] },
  archive: { steps: ['Choose or drop a ZIP, TAR, TAR.GZ or GZ file, or switch to Create an archive.', 'See the files inside, or add your own files and pick ZIP or TAR.GZ.', 'Download one file, everything as a ZIP, or the new archive.'] },
  bgremove: { steps: ['Choose, drop or paste a PNG, JPEG or WebP image. The first time, the small model (about 4.4 MB) is downloaded once.', 'Check the preview on the checkered background. Pick transparent, a color or a blurred background, and adjust the edges or paint with the brush to fix mistakes.', 'Download the result as PNG or WebP, or copy it.'] },
  sqlite: { steps: ['Choose or drop a .db, .sqlite or .sqlite3 file, or create an empty database.', 'Pick a table to browse, sort and filter its rows, or switch to SQL and run a query (Ctrl+Enter). In the SQL editor, Tab indents; press Esc, then Tab to move on.', 'Edit rows if you like, then download the database or export a table or result as CSV or JSON.'] },
  javascript: { steps: ['Write or paste JavaScript, or pick an example. The first run loads the JavaScript engine once (about 639 KB).', 'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for prompt(), and Stop if the code runs too long.', 'Read the console output, errors and the value of the last line below, then copy or download them. Nothing is uploaded or saved.'], sample: { text: 'const squares = [1, 2, 3, 4, 5].map((n) => n * n);\nconsole.log(squares);\nsquares.reduce((a, b) => a + b);\n' } },
  csharp: { steps: ['Write or paste C# code, or pick an example. The first run loads .NET and the C# compiler once (about 8 MB).', 'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for Console.ReadLine(), and Stop if the code runs too long.', 'Read the output and errors below, then copy or download them. Nothing is uploaded or saved.'], sample: { text: 'var squares = Enumerable.Range(1, 5).Select(n => n * n);\nConsole.WriteLine(string.Join(", ", squares));\nsquares.Sum()\n' } },
  python: { steps: ['Write or paste Python code, or pick an example. The first run loads the Python runtime once (about 13 MB).', 'Press Run (Ctrl+Enter). In the editor, Tab indents; press Esc, then Tab to move on. Use the Input box for input(), and Stop if the code runs too long.', 'Read the output and errors below, then copy or download them. Nothing is uploaded or saved.'], sample: { text: 'for i in range(1, 6):\n    print(i, i * i)\n' } },
  sheet: { steps: ['Choose or drop an .xlsx, .xlsm or .ods file, or switch to CSV to .xlsx.', 'Pick a sheet and check the first rows in the table.', 'Choose CSV or JSON and its options, convert, then copy or download.'] },
  markdown: { steps: ['Write Markdown on the left and watch the preview.', 'Use the toolbar for headings, lists, links and tables.', 'Copy or download it as .md or HTML. Switch mode to turn HTML into Markdown.'] },
  topdf: { steps: ['Paste text or Markdown, or choose a .md or .txt file.', 'Pick the page size, font and page numbers.', 'Make the PDF and download it.'] },
  imgedit: { steps: ['Choose an image, then pick a tool: crop, rotate, favicon or compare.', 'Adjust it and check the preview.', 'Save the result. Nothing leaves your device.'] },
  photo: { steps: ['Choose Resize & compress, Remove metadata, Images to PDF or Image to text (OCR), then choose your image.', 'Set the size, see what the photo reveals about where it was taken, or pick the language of the text.', 'Download the result.'] },
  docs: { steps: ['Pick a converter, then choose a Word file or paste Markdown.', 'Check the preview.', 'Copy or download the clean HTML or text.'] },
  video: { steps: ['Choose or drop a video.', 'Pick MP4, WebM or GIF and a size.', 'Convert it, watch the preview and download it. Large files take a while.'] },
  audio: { steps: ['Choose an audio or video file.', 'Pick the format and quality, or switch to Transcribe to turn speech into text. To use only part, drag the handles on the waveform.', 'Convert it, or download the speech model once and transcribe. Then download the result.'] },
  crypto: { steps: ['Pick a tool: checksum, encrypt text, read a certificate or make 2FA codes.', 'Choose a file, or paste text, a checksum or a certificate.', 'The result appears at once. Nothing is uploaded.'] },
  hash: { steps: ['Pick Hash, Base64 or JWT.', 'Paste text or choose a file, or paste a token for JWT.', 'Copy the result. Everything is computed on this device.'], sample: { text: 'hello world', mode: 'hash' } },
  qr: { steps: ['Type or paste text or a link.', 'Pick the error correction level.', 'Save the code as PNG or SVG.'], sample: { text: 'https://example.com' } },
  ids: { steps: ['Pick UUID v4, UUID v7 or ULID.', 'Choose how many you need and the format.', 'Copy one or all of them.'] },
  time: { steps: ['Pick Timestamp, Time zones or Cron.', 'Type a Unix time, a date or a cron expression.', 'Read the result in plain words and copy what you need.'] },
  color: { steps: ['Type or pick a color in any format.', 'See it in HEX, RGB, HSL and OKLCH, and check its contrast.', 'Or choose an image to find its main colors.'] },
  gen: { steps: ['Pick a tool: JWT, cron or mock data.', 'Fill in the choices. Use test values only.', 'Copy the result.'] },
  format: { steps: ['Pick JSON diff, SQL, HTML or CSS.', 'Paste your text (two versions for a diff).', 'Read the differences or copy the tidy result.'] },
  data: { steps: ['Pick the format you have and the format you want.', 'Paste your data or choose a file. Use Detect format if unsure.', 'Copy the result or save it as a file.'], sample: { text: '[{"id":1,"name":"Ada","city":"London"},{"id":2,"name":"Linus","city":"Helsinki"}]' } },
  query: { steps: ['Paste your JSON.', 'Pick JSONPath or jq and type a query, or choose an example.', 'The matches appear as you type. Copy them when they look right.'] },
  datauri: { steps: ['Choose or drop an image to get its data URI, or switch to Data URI to image.', 'Pick how to write it: data URI, HTML, CSS or Base64 only.', 'Copy the text, or in the other mode save the picture.'], sample: { text: 'data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'64\' height=\'64\'%3E%3Ccircle cx=\'32\' cy=\'32\' r=\'28\' fill=\'%230064d2\'/%3E%3C/svg%3E' } },
  openapi: { steps: ['Paste an OpenAPI or Swagger document, or open a file.', 'Search the endpoints or filter by method, and open one to see its details.', 'Switch to Schemas to browse the data types. Copy the curl example if you need it.'] },
  curl: { steps: ['Paste a curl command, or switch to Build a request.', 'Pick fetch, axios, Python, HTTPie, Go or curl.', 'Copy the code. Nothing is sent: it only writes text.'] },
  yaml: { steps: ['Paste YAML or JSON.', 'Pick the direction.', 'Copy the result. Mistakes point to the line.'], sample: { text: 'name: Morph\ntags:\n  - yaml\n  - json\nsettings:\n  debug: false\n  retries: 3\n' } },
  encode: { steps: ['Pick URL, HTML, Unicode or hex.', 'Choose Encode or Decode and paste your text.', 'Copy the result, or use it as the next input.'], sample: { text: 'Hello, wörld! 100% <ready> & more' } },
  types: { steps: ['Paste a sample of JSON.', 'Pick the language and options.', 'Copy or download the types, and check them against your data.'], sample: { text: '{"id":1,"name":"Ada","email":null,"tags":["a","b"],"address":{"city":"London","zip":"N1"}}' } },
  utils: { steps: ['Pick a utility: units, password, number bases or placeholder text.', 'Fill in the amount or the settings.', 'Copy the result.'] },
  text: { steps: ['Pick a tool: compare, regex, case, count, Unicode or test data.', 'Paste your text.', 'Read the result and copy it.'], sample: { text: 'Morph runs in your browser. Your files and text stay on your device, so you can use it without an account.\n\nPaste your own text here to count words and see how easy it is to read.', mode: 'count' } },
};
