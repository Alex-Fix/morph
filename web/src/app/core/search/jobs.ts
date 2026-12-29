import type { Tab, TabTool } from './tabs';

interface JobText {
  /** Stable, never shown. Its translated search words are under the key `search:<id>`. */
  id: string;
  /** English text, the i18n key. */
  label: string;
  /** English search words. Where two jobs are opposites (Word to PDF, PDF to Word), what goes in stands before what comes out, with the verb at both ends. */
  words: string;
  /** Morph cannot really do this job: the label says what the closest tool does. Hidden when a real job on the same tab fits as well. */
  gap?: true;
  /**
   * The query must have a word of each of these groups, so "png to jpg" is not "Make a photo smaller". They stand in `words` too.
   * Where a language has its own words for the first group, they are under the key `search:<id>:must`.
   */
  must?: readonly string[];
}
/** Something people want to do, and the tool (and tab) that does it. `mode` is left out when the tool has no tabs. */
export type Job =
  | { [T in TabTool]: JobText & { tool: T; mode: Tab<T> } }[TabTool]
  | (JobText & { tool: string; mode?: undefined });

/** In list order, which is the last tie-breaker of the search. */
export const JOBS: readonly Job[] = [
  { id: 'pdf-merge', tool: 'pdf', mode: 'merge', label: 'Merge PDFs', words: 'combine join merge put together several pdf documents' },
  { id: 'pdf-split', tool: 'pdf', mode: 'split', label: 'Split a PDF', words: 'split separate cut divide extract pdf pages parts' },
  { id: 'pdf-organize', tool: 'pdf', mode: 'organize', label: 'Rotate or pick PDF pages', words: 'rotate turn extract remove delete keep select pick pdf pages' },
  { id: 'pdf-arrange', tool: 'pdf', mode: 'arrange', label: 'Reorder PDF pages', words: 'reorder rearrange arrange organize order sort move delete remove pdf pages' },
  { id: 'pdf-compress', tool: 'pdf', mode: 'compress', label: 'Make a PDF smaller', words: 'compress shrink reduce optimize smaller size pdf' },
  { id: 'pdf-sign', tool: 'pdf', mode: 'sign', label: 'Sign a PDF', words: 'sign signature esign esignature autograph initials pdf document contract' },
  { id: 'pdf-redact', tool: 'pdf', mode: 'redact', label: 'Black out text in a PDF', words: 'redact censor hide cover remove text information black out blackout pdf' },
  { id: 'pdf-fill', tool: 'pdf', mode: 'fill', label: 'Fill in a PDF form', words: 'fill in out complete pdf form fields' },
  { id: 'pdf-text', tool: 'pdf', mode: 'text', label: 'Get the text out of a PDF', words: 'extract get copy read convert pdf to text txt' },
  { id: 'pdf-images', must: ['pdf'], tool: 'pdf', mode: 'text', label: 'Save PDF pages as images', words: 'convert export save turn pdf pages to image picture photo png jpg jpeg convert' },
  { id: 'pdf-scan', tool: 'pdf', mode: 'text', label: 'Read a scanned PDF', words: 'ocr recognize read make searchable scan scanned pdf text' },
  { id: 'photo-resize', must: ['compress shrink resize reduce smaller size scale'], tool: 'photo', mode: 'resize', label: 'Make a photo smaller', words: 'compress shrink resize reduce smaller size scale photo image picture jpg jpeg png webp' },
  { id: 'photo-strip', tool: 'photo', mode: 'strip', label: 'Remove the location from a photo', words: 'remove delete strip clean hidden location gps geotag exif metadata data photo image picture' },
  { id: 'photo-pdf', must: ['pdf'], tool: 'photo', mode: 'pdf', label: 'Turn photos into a PDF', words: 'convert combine turn photo image picture scan jpg jpeg png to pdf convert' },
  { id: 'photo-ocr', tool: 'photo', mode: 'ocr', label: 'Copy the text from a picture', words: 'ocr extract get read recognize scan copy text photo image picture screenshot to text' },
  { id: 'imgedit-crop', tool: 'imgedit', mode: 'edit', label: 'Crop a picture', words: 'crop cut trim picture photo image' },
  { id: 'imgedit-rotate', tool: 'imgedit', mode: 'edit', label: 'Rotate or flip a picture', words: 'rotate turn flip mirror picture photo image' },
  { id: 'imgedit-icons', tool: 'imgedit', mode: 'icons', label: 'Make a favicon', words: 'make create generate favicon icon ico app website' },
  { id: 'imgedit-compare', tool: 'imgedit', mode: 'compare', label: 'Compare two pictures', words: 'compare difference picture photo image before after' },
  { id: 'video-convert', must: ['mov avi mkv webm mp4 gif'], tool: 'video', mode: 'convert', label: 'Convert a video to MP4, WebM or GIF', words: 'convert change turn video movie film clip mov avi mkv webm mp4 to gif mp4 webm convert' },
  { id: 'video-trim', must: ['trim cut shorten clip'], tool: 'video', mode: 'trim', label: 'Trim a video', words: 'trim cut shorten clip video videos movie film mp4 mov' },
  { id: 'audio-convert', tool: 'audio', mode: 'convert', label: 'Convert a sound file to MP3', words: 'convert sound audio music song wav m4a flac ogg to mp3' },
  { id: 'audio-trim', tool: 'audio', mode: 'convert', label: 'Trim a sound file', words: 'trim cut shorten clip sound audio music song mp3 ringtone' },
  { id: 'audio-extract', must: ['extract rip sound audio music mp3'], tool: 'audio', mode: 'convert', label: 'Get the sound out of a video', words: 'convert extract get rip video mp4 to sound audio music mp3 convert' },
  { id: 'audio-speech', must: ['transcribe transcript transcription dictation speech voice text subtitles'], tool: 'audio', mode: 'transcribe', label: 'Turn speech into text', words: 'convert transcribe transcript transcription dictation speech voice recording audio video to text subtitles convert' },
  { id: 'audio-notes', must: ['notes note melody piano midi mid score sheet musicxml'], tool: 'audio', mode: 'notes', label: 'Write down the notes of a melody or a piano', words: 'find get write down transcribe convert notes note melody music song tune singing humming recording audio mp3 wav to sheet music score midi mid musicxml piano chords pdf' },
  { id: 'docs-word', must: ['word docx'], tool: 'docs', mode: 'docx', label: 'Turn a Word file into HTML', words: 'convert open word docx document to html web page' },
  { id: 'docs-word-pdf', must: ['word docx', 'pdf'], tool: 'docs', mode: 'wordpdf', label: 'Turn a Word file into a PDF', words: 'convert save word docx document to pdf convert' },
  { id: 'docs-markdown', tool: 'docs', mode: 'markdown', label: 'Turn Markdown into HTML', words: 'convert markdown md to html web page' },
  { id: 'docs-csvjson', tool: 'docs', mode: 'csvjson', label: 'Convert between CSV and JSON', words: 'convert csv json csv' },
  { id: 'archive-open', tool: 'archive', mode: 'open', label: 'Open a ZIP file', words: 'open unzip extract unpack decompress zip tar gz tgz archive' },
  { id: 'archive-create', tool: 'archive', mode: 'create', label: 'Make a ZIP file', words: 'make create zip compress pack bundle folder archive tar tgz' },
  { id: 'sheet-csv', tool: 'sheet', mode: 'open', label: 'Save an Excel file as CSV', words: 'convert open excel xlsx ods spreadsheet to csv convert' },
  { id: 'sheet-excel', tool: 'sheet', mode: 'create', label: 'Turn a CSV file into Excel', words: 'convert open csv to excel xlsx spreadsheet convert' },
  { id: 'utils-units', tool: 'utils', mode: 'units', label: 'Convert units', words: 'convert unit length weight volume temperature miles km kilometers feet inches cm meters pounds lbs kg ounces grams gallons liters celsius fahrenheit' },
  { id: 'utils-password', tool: 'utils', mode: 'password', label: 'Make a strong password', words: 'make create generate generator strong random secure safe password' },
  { id: 'utils-bases', tool: 'utils', mode: 'bases', label: 'Convert number bases', words: 'convert number base binary hex hexadecimal octal decimal' },
  { id: 'utils-lorem', tool: 'utils', mode: 'lorem', label: 'Make placeholder text', words: 'make generate lorem ipsum placeholder dummy filler sample text' },
  { id: 'csharp-run', must: ['csharp dotnet cs'], tool: 'csharp', label: 'Run C# code', words: 'run compile execute start test try csharp cs dotnet code program snippet script online compiler playground' },
  // Jobs Morph cannot do yet.
  { id: 'gap-pdf-word', must: ['word docx', 'pdf'], gap: true, tool: 'pdf', mode: 'text', label: 'Get the text out of a PDF (no Word file)', words: 'convert save pdf to word docx convert' },
  { id: 'gap-heic', must: ['heic heif iphone'], gap: true, tool: 'photo', mode: 'resize', label: 'Open a HEIC photo (if this browser can)', words: 'convert open heic heif iphone photo picture image to jpg jpeg png webp pdf convert' },
];

/** English words that say nothing about the job. Each language adds its own under the key `search:filler`. */
export const FILLER = 'a an the to of in on into from for with and or as at by my your this that these it its is are be can could do does i me we you how what where when which please want need would file files online free';
