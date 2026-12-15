type Dict = Readonly<Record<string, string>>;

/** encode page texts: English text -> translation. */
export const dict: Dict = {
  'Encode': 'Кодувати',
  'Decode': 'Декодувати',
  'Input text': 'Вхідний текст',
  'Use as input': 'Використати як вхідні дані',
  'Something went wrong.': 'Щось пішло не так.',
  'Converted on this device. URL uses component encoding (spaces become %20), and decoding turns + into a space; HTML handles the five special characters and common named and numeric entities; Hex works on UTF-8 bytes.': 'Перетворення відбувається на цьому пристрої. URL використовує кодування компонентів (пробіли стають %20), а декодування перетворює + на пробіл; HTML обробляє п’ять спеціальних символів і поширені іменовані та числові сутності; Hex працює з байтами UTF-8.',
  'This text has a broken emoji or symbol (half of a surrogate pair), which cannot be URL encoded.': 'У цьому тексті є пошкоджений емодзі або символ (половина сурогатної пари), який неможливо закодувати як URL.',
  'This is not valid URL encoding (a % sign is not followed by two hex digits, or the bytes are not UTF-8).': 'Це некоректне кодування URL (після знака % немає двох шістнадцяткових цифр або байти не в UTF-8).',
  'Hex text needs pairs of digits 0-9 and a-f, for example "48 65 6c 6c 6f".': 'Шістнадцятковий текст має складатися з пар цифр 0-9 та a-f, наприклад "48 65 6c 6c 6f".',
  'These bytes are not valid UTF-8 text.': 'Ці байти не є коректним текстом UTF-8.',
};
