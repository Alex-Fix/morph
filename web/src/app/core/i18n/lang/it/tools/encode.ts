type Dict = Readonly<Record<string, string>>;

/** encode page texts: English text -> translation. */
export const dict: Dict = {
  'Encode': 'Codifica',
  'Decode': 'Decodifica',
  'Input text': 'Testo di input',
  'Use as input': 'Usa come input',
  'Something went wrong.': 'Qualcosa è andato storto.',
  'Converted on this device. URL uses component encoding (spaces become %20), and decoding turns + into a space; HTML handles the five special characters and common named and numeric entities; Hex works on UTF-8 bytes.': 'La conversione avviene su questo dispositivo. URL usa la codifica per componenti (gli spazi diventano %20) e la decodifica trasforma + in uno spazio; HTML gestisce i cinque caratteri speciali e le entità con nome e numeriche più comuni; Hex lavora su byte UTF-8.',
  'This text has a broken emoji or symbol (half of a surrogate pair), which cannot be URL encoded.': 'Questo testo contiene un’emoji o un simbolo danneggiato (metà di una coppia surrogata) che non può essere codificato come URL.',
  'This is not valid URL encoding (a % sign is not followed by two hex digits, or the bytes are not UTF-8).': 'Non è una codifica URL valida (un segno % non è seguito da due cifre esadecimali, oppure i byte non sono UTF-8).',
  'Hex text needs pairs of digits 0-9 and a-f, for example "48 65 6c 6c 6f".': 'Il testo esadecimale richiede coppie di cifre 0-9 e a-f, ad esempio "48 65 6c 6c 6f".',
  'These bytes are not valid UTF-8 text.': 'Questi byte non sono un testo UTF-8 valido.',
};
