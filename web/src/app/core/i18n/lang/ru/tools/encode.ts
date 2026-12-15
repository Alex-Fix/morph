type Dict = Readonly<Record<string, string>>;

/** encode page texts: English text -> translation. */
export const dict: Dict = {
  'Encode': 'Кодировать',
  'Decode': 'Декодировать',
  'Input text': 'Входной текст',
  'Use as input': 'Использовать как вход',
  'Something went wrong.': 'Что-то пошло не так.',
  'Converted on this device. URL uses component encoding (spaces become %20), and decoding turns + into a space; HTML handles the five special characters and common named and numeric entities; Hex works on UTF-8 bytes.': 'Преобразование выполняется на этом устройстве. URL использует кодирование компонентов (пробелы становятся %20), а при декодировании + превращается в пробел; HTML обрабатывает пять специальных символов и распространённые именованные и числовые сущности; Hex работает с байтами UTF-8.',
  'This text has a broken emoji or symbol (half of a surrogate pair), which cannot be URL encoded.': 'В этом тексте есть повреждённый эмодзи или символ (половина суррогатной пары), который нельзя закодировать как URL.',
  'This is not valid URL encoding (a % sign is not followed by two hex digits, or the bytes are not UTF-8).': 'Это некорректное URL-кодирование (после знака % нет двух шестнадцатеричных цифр или байты не в UTF-8).',
  'Hex text needs pairs of digits 0-9 and a-f, for example "48 65 6c 6c 6f".': 'Шестнадцатеричный текст должен состоять из пар цифр 0-9 и a-f, например "48 65 6c 6c 6f".',
  'These bytes are not valid UTF-8 text.': 'Эти байты не являются корректным текстом UTF-8.',
};
