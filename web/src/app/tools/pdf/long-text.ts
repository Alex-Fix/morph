import { PDFHexString, PDFString, pdfDocEncodingDecode } from 'pdf-lib';

/** pdf-lib hands every letter of a text to one function call, and Chrome's workers have room for about 62,000 of them. */
const CHUNK = 10_000;

/** What pdf-lib's `decodeText` gives, for a text of any length. */
export function decodeLong(bytes: Uint8Array): string {
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  let text = '';
  for (let i = 0; i < bytes.length; i += CHUNK) text += pdfDocEncodingDecode(bytes.subarray(i, i + CHUNK));
  return text;
}

let done = false;
/** Lets pdf-lib read long texts. It is changed in place, because pdf-lib also reads the values itself, for example when an option is set. */
export function allowLongTexts(): void {
  if (done) return;
  done = true;
  for (const type of [PDFString, PDFHexString] as { prototype: { asBytes(): Uint8Array; decodeText(): string } }[]) {
    const short = type.prototype.decodeText;
    type.prototype.decodeText = function () {
      const bytes = this.asBytes();
      return bytes.length > CHUNK ? decodeLong(bytes) : short.call(this);
    };
  }
}
