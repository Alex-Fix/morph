import { PDFArray, PDFDict, PDFField, PDFName, PDFRawStream, PDFStream, decodePDFRawStream } from 'pdf-lib';

/** What one place of a field shows now. */
export interface Shown {
  /** Without spaces and line breaks; empty when nothing is shown. */
  text: string;
  /** False when `text` may be wrong: the drawing is too big, or its font numbers the letters in its own way. */
  readable: boolean;
}

const NOTHING: Shown = { text: '', readable: true };
const UNKNOWN: Shown = { text: '?', readable: false };
/** Largest drawing that is looked at, packed or unpacked. The longest value fits. */
const MAX_BYTES = 1_000_000;
/** What is unpacked for a whole form. Drawings after that count as unreadable. */
const MAX_TOTAL = 50_000_000;

/** Reads drawings, each only once: many fields may share one. */
export class ShownReader {
  private readonly known = new Map<PDFRawStream, Shown>();
  constructor(private left = MAX_TOTAL) {}

  of(field: PDFField): Shown[] {
    return field.acroField.getWidgets().map((w) => {
      let drawing: PDFStream | PDFDict | undefined;
      try {
        drawing = w.getAppearances()?.normal;
      } catch {
        return NOTHING;
      }
      if (!(drawing instanceof PDFStream)) return NOTHING;
      if (!(drawing instanceof PDFRawStream)) return UNKNOWN;
      let shown = this.known.get(drawing);
      if (!shown) this.known.set(drawing, (shown = this.read(drawing)));
      return shown;
    });
  }

  private read(drawing: PDFRawStream): Shown {
    const max = Math.min(MAX_BYTES, this.left);
    if (max <= 0) return UNKNOWN;
    let used = max; // also when it fails: it may have been unpacked up to there
    try {
      const content = unpack(drawing, max);
      used = content.length;
      const text = new TextDecoder('windows-1252').decode(stringBytes(content)).replace(/\s/g, '');
      return { text, readable: !hasOwnNumbers(drawing.dict) };
    } catch {
      return UNKNOWN;
    } finally {
      this.left -= used;
    }
  }
}

/** Unpacks a drawing, and fails when it gets too big: a few bytes can hold gigabytes. */
export function unpack(drawing: PDFRawStream, max = MAX_BYTES): Uint8Array {
  const filter = drawing.dict.lookup(PDFName.of('Filter'));
  if (drawing.contents.length > max || (filter instanceof PDFArray && filter.size() > 1)) throw new Error('Too much to read.');
  const stream = decodePDFRawStream(drawing) as unknown as { decode(): Uint8Array; ensureBuffer?(size: number): Uint8Array };
  const grow = stream.ensureBuffer;
  // Every decoder of pdf-lib asks here for room before it writes.
  if (grow) {
    stream.ensureBuffer = (size) => {
      if (size > max) throw new Error('Too much to read.');
      return grow.call(stream, size);
    };
  }
  return stream.decode();
}

/** Whether a font of the drawing is not one with the usual one-byte letters: composite, drawn by the PDF, or with only some letters of a font. */
function hasOwnNumbers(dict: PDFDict): boolean {
  const resources = dict.lookup(PDFName.of('Resources'));
  const fonts = resources instanceof PDFDict ? resources.lookup(PDFName.of('Font')) : undefined;
  if (!(fonts instanceof PDFDict)) return false;
  return fonts.keys().some((key) => {
    const font = fonts.lookup(key);
    if (!(font instanceof PDFDict)) return false;
    const type = font.lookup(PDFName.of('Subtype'));
    const base = font.lookup(PDFName.of('BaseFont'));
    return type === PDFName.of('Type0') || type === PDFName.of('Type3') || (base instanceof PDFName && /^[A-Z]{6}\+/.test(base.decodeText()));
  });
}

const code = (ch: string) => ch.charCodeAt(0);
const [OPEN, CLOSE, BACKSLASH, LESS, MORE, SPACE, NEWLINE, RETURN] = ['(', ')', '\\', '<', '>', ' ', '\n', '\r'].map(code);
const isOctal = (c: number) => c >= 0x30 && c <= 0x37;

/** The bytes of all strings in a drawing, one after the other. Goes through it once. Strings in a list of properties (`<< >>`) are not shown, so they are left out. */
export function stringBytes(content: Uint8Array): Uint8Array {
  const out = new Uint8Array(content.length);
  let n = 0;
  let lists = 0;
  let i = 0;
  const put = (byte: number) => { if (lists === 0) out[n++] = byte; };
  while (i < content.length) {
    const c = content[i++];
    if (c === OPEN) {
      for (let depth = 1; i < content.length; ) {
        let b = content[i++];
        if (b === OPEN) depth++;
        else if (b === CLOSE && --depth === 0) break;
        else if (b === BACKSLASH) {
          if (i >= content.length) break;
          b = content[i++];
          if (isOctal(b)) {
            b -= 0x30;
            for (let k = 0; k < 2 && i < content.length && isOctal(content[i]); k++) b = b * 8 + content[i++] - 0x30;
          } else if (b === NEWLINE || b === RETURN) {
            if (b === RETURN && content[i] === NEWLINE) i++;
            continue;
          } else if ('nrtbf'.includes(String.fromCharCode(b))) b = SPACE;
        }
        put(b);
      }
    } else if (c === LESS) {
      if (content[i] === LESS) { lists++; i++; continue; }
      let high = -1;
      for (; i < content.length && content[i] !== MORE; i++) {
        const digit = parseInt(String.fromCharCode(content[i]), 16);
        if (Number.isNaN(digit)) continue;
        if (high < 0) high = digit;
        else { put(high * 16 + digit); high = -1; }
      }
      if (high >= 0) put(high * 16);
      i++;
    } else if (c === MORE && content[i] === MORE) {
      lists = Math.max(0, lists - 1);
      i++;
    }
  }
  return out.subarray(0, n);
}
