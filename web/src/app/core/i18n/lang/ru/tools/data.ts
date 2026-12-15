type Dict = Readonly<Record<string, string>>;

/** data page texts: English text -> translation. */
export const dict: Dict = {
  'Convert from': 'Конвертировать из',
  'Swap formats': 'Поменять форматы местами',
  'Detect numbers, true/false and empty values': 'Распознавать числа, true/false и пустые значения',
  'First row has the column names': 'Первая строка содержит названия столбцов',
  'Delimiter': 'Разделитель',
  'Read and write XML attributes': 'Читать и записывать атрибуты XML',
  'Root element': 'Корневой элемент',
  'Detect format': 'Определить формат',
  '{format} input': 'Входные данные {format}',
  'Converted on this device. Nothing is uploaded. Comments and formatting are not kept, and TOML cannot hold empty values.': 'Преобразовано на этом устройстве. Ничего не отправляется. Комментарии и форматирование не сохраняются, а TOML не может хранить пустые значения.',
  'Not valid {format}: {detail}': 'Недопустимый {format}: {detail}',
  'Could not write {format}: {detail}': 'Не удалось записать {format}: {detail}',
  'Could not convert: {detail}': 'Не удалось преобразовать: {detail}',
  'That is too large to convert here (over 500 KB of text).': 'Это слишком большой объём для преобразования здесь (более 500 КБ текста).',
  'CSV needs a list of objects, like [{"a":1},{"a":2}], or a list of lists.': 'Для CSV нужен список объектов, например [{"a":1},{"a":2}], или список списков.',
  'TOML needs an object at the top level, like {"name": "value"}. A list or a single value cannot be written as TOML.': 'TOML требует объект на верхнем уровне, например {"name": "value"}. Список или одиночное значение нельзя записать как TOML.',
  'The root element name must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Имя корневого элемента должно начинаться с буквы и содержать только буквы, цифры, точки, дефисы и подчёркивания.',
  'XML element and attribute names must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Имена элементов и атрибутов XML должны начинаться с буквы и содержать только буквы, цифры, точки, дефисы и подчёркивания.',
  'TOML cannot hold an empty value inside a list.': 'TOML не может хранить пустое значение внутри списка.',
};
