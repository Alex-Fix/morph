type Dict = Readonly<Record<string, string>>;

/** encode page texts: English text -> translation. */
export const dict: Dict = {
  'Encode': 'Kodieren',
  'Decode': 'Dekodieren',
  'Input text': 'Eingabetext',
  'Use as input': 'Als Eingabe verwenden',
  'Something went wrong.': 'Etwas ist schiefgelaufen.',
  'Converted on this device. URL uses component encoding (spaces become %20), and decoding turns + into a space; HTML handles the five special characters and common named and numeric entities; Hex works on UTF-8 bytes.': 'Die Umwandlung erfolgt auf diesem Gerät. URL nutzt Komponentenkodierung (Leerzeichen werden zu %20), beim Dekodieren wird + zu einem Leerzeichen; HTML behandelt die fünf Sonderzeichen sowie gängige benannte und numerische Entitäten; Hex arbeitet mit UTF-8-Bytes.',
  'This text has a broken emoji or symbol (half of a surrogate pair), which cannot be URL encoded.': 'Dieser Text enthält ein defektes Emoji oder Symbol (die Hälfte eines Surrogatpaars), das sich nicht als URL kodieren lässt.',
  'This is not valid URL encoding (a % sign is not followed by two hex digits, or the bytes are not UTF-8).': 'Das ist keine gültige URL-Kodierung (auf ein %-Zeichen folgen keine zwei Hex-Ziffern, oder die Bytes sind nicht UTF-8).',
  'Hex text needs pairs of digits 0-9 and a-f, for example "48 65 6c 6c 6f".': 'Hex-Text braucht Ziffernpaare aus 0-9 und a-f, zum Beispiel "48 65 6c 6c 6f".',
  'These bytes are not valid UTF-8 text.': 'Diese Bytes sind kein gültiger UTF-8-Text.',
};
