type Dict = Readonly<Record<string, string>>;

/** json page texts: English text -> translation. */
export const dict: Dict = {
  'Pretty': 'Читабельний',
  'Minify': 'Мінімізований',
  'Indent': 'Відступ',
  '2 spaces': '2 пробіли',
  '4 spaces': '4 пробіли',
  'Tab': 'Табуляція',
  'JSON input': 'Дані JSON',
  'Save file': 'Зберегти файл',
  'Formatted JSON': 'Відформатований JSON',
  'The formatted result appears here once the JSON is valid.': 'Відформатований результат з’явиться тут, щойно JSON буде коректним.',
  'Valid JSON': 'JSON коректний',
  '{inB} B to {outB} B · done on this device in {ms} ms': '{inB} Б у {outB} Б · виконано на цьому пристрої за {ms} мс',
  'This is not valid JSON.': 'Це не коректний JSON.',
  'The JSON ends too early. Check for a missing closing bracket, brace or quote.': 'JSON закінчується зарано. Перевірте, чи немає пропущеної закриваючої дужки, фігурної дужки або лапки.',
  'Paste or choose some JSON to format it.': 'Вставте або виберіть JSON, щоб його відформатувати.',
  'This is not valid JSON. Check line {line}, column {column}.': 'Це не коректний JSON. Перевірте рядок {line}, стовпець {column}.',
};
