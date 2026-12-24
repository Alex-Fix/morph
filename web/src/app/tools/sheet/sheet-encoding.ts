/** Text encodings for CSV files. Pure: no Angular, no DOM (TextDecoder only). */

export type CsvEncoding = 'utf-8' | 'windows-1252' | 'windows-1251' | 'windows-1250' | 'windows-1254' | 'utf-16le' | 'utf-16be';

export const CSV_ENCODINGS: readonly { id: CsvEncoding; label: string }[] = [
  { id: 'utf-8', label: 'UTF-8' },
  { id: 'windows-1252', label: 'Windows-1252 (Western)' },
  { id: 'windows-1251', label: 'Windows-1251 (Cyrillic)' },
  { id: 'windows-1250', label: 'Windows-1250 (Central European)' },
  { id: 'windows-1254', label: 'Windows-1254 (Turkish)' },
  { id: 'utf-16le', label: 'UTF-16 LE' },
  { id: 'utf-16be', label: 'UTF-16 BE' },
];

export interface DecodedCsv {
  text: string;
  encoding: CsvEncoding;
  /** True when the bytes are not valid UTF-8 and no byte order mark said otherwise, so the encoding is a guess (Windows-1252). */
  guessed: boolean;
  /** True when the text holds U+FFFD, the replacement character: some bytes could not be decoded. */
  lossy: boolean;
}

/** Decodes CSV bytes. Without `forced`: a byte order mark decides, else strict UTF-8, else Windows-1252 (flagged as `guessed`). */
export function decodeCsv(b: Uint8Array, forced?: CsvEncoding): DecodedCsv {
  let encoding: CsvEncoding;
  let guessed = false;
  const body = b;
  if (forced) encoding = forced;
  else if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) encoding = 'utf-8';
  else if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) encoding = 'utf-16le';
  else if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) encoding = 'utf-16be';
  else {
    encoding = 'utf-8';
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(b);
    } catch {
      encoding = 'windows-1252';
      guessed = true;
    }
  }
  // TextDecoder drops a matching BOM by itself (ignoreBOM is false), so the bytes go in as they are.
  const text = new TextDecoder(encoding).decode(body);
  return { text, encoding, guessed, lossy: text.includes('\ufffd') };
}

/** A ZIP (such as .xlsx), PDF, PNG or JPEG by its first bytes. Not a test for control characters: UTF-16 text without a byte order mark has them too. */
export function isKnownBinary(b: Uint8Array): boolean {
  return ['504b0304', '25504446', '89504e47', 'ffd8ff'].some((magic) => magic.match(/../g)!.every((hex, i) => b[i] === parseInt(hex, 16)));
}
