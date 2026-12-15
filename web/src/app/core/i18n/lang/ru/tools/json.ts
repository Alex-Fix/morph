type Dict = Readonly<Record<string, string>>;

/** json page texts: English text -> translation. */
export const dict: Dict = {
  'Pretty': 'Читаемый',
  'Minify': 'Минифицированный',
  'Indent': 'Отступ',
  '2 spaces': '2 пробела',
  '4 spaces': '4 пробела',
  'Tab': 'Табуляция',
  'JSON input': 'Данные JSON',
  'Save file': 'Сохранить файл',
  'Formatted JSON': 'Отформатированный JSON',
  'The formatted result appears here once the JSON is valid.': 'Отформатированный результат появится здесь, как только JSON станет корректным.',
  'Valid JSON': 'JSON корректен',
  '{inB} B to {outB} B · done on this device in {ms} ms': '{inB} Б в {outB} Б · выполнено на этом устройстве за {ms} мс',
  'This is not valid JSON.': 'Это некорректный JSON.',
  'The JSON ends too early. Check for a missing closing bracket, brace or quote.': 'JSON обрывается слишком рано. Проверьте, нет ли пропущенной закрывающей скобки, фигурной скобки или кавычки.',
  'Paste or choose some JSON to format it.': 'Вставьте или выберите JSON, чтобы отформатировать его.',
  'This is not valid JSON. Check line {line}, column {column}.': 'Это некорректный JSON. Проверьте строку {line}, столбец {column}.',
};
