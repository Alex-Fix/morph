type Dict = Readonly<Record<string, string>>;

/** encode page texts: English text -> translation. */
export const dict: Dict = {
  'Encode': 'Zakoduj',
  'Decode': 'Zdekoduj',
  'Input text': 'Tekst wejściowy',
  'Use as input': 'Użyj jako dane wejściowe',
  'Something went wrong.': 'Coś poszło nie tak.',
  'Converted on this device. URL uses component encoding (spaces become %20), and decoding turns + into a space; HTML handles the five special characters and common named and numeric entities; Hex works on UTF-8 bytes.': 'Konwersja odbywa się na tym urządzeniu. URL używa kodowania komponentów (spacje zamieniają się w %20), a dekodowanie zamienia + na spację; HTML obsługuje pięć znaków specjalnych oraz popularne encje nazwane i numeryczne; Hex działa na bajtach UTF-8.',
  'This text has a broken emoji or symbol (half of a surrogate pair), which cannot be URL encoded.': 'Ten tekst zawiera uszkodzony emoji lub symbol (połowę pary zastępczej), którego nie można zakodować jako URL.',
  'This is not valid URL encoding (a % sign is not followed by two hex digits, or the bytes are not UTF-8).': 'To nie jest poprawne kodowanie URL (po znaku % nie następują dwie cyfry szesnastkowe lub bajty nie są w UTF-8).',
  'Hex text needs pairs of digits 0-9 and a-f, for example "48 65 6c 6c 6f".': 'Tekst szesnastkowy wymaga par cyfr 0-9 i a-f, na przykład "48 65 6c 6c 6f".',
  'These bytes are not valid UTF-8 text.': 'Te bajty nie są poprawnym tekstem UTF-8.',
};
