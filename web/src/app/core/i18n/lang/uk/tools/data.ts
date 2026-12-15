type Dict = Readonly<Record<string, string>>;

/** data page texts: English text -> translation. */
export const dict: Dict = {
  'Convert from': 'Конвертувати з',
  'Swap formats': 'Поміняти формати місцями',
  'Detect numbers, true/false and empty values': 'Розпізнавати числа, true/false і порожні значення',
  'First row has the column names': 'Перший рядок містить назви стовпців',
  'Delimiter': 'Роздільник',
  'Read and write XML attributes': 'Читати й записувати атрибути XML',
  'Root element': 'Кореневий елемент',
  'Detect format': 'Визначити формат',
  '{format} input': 'Вхідні дані {format}',
  'Converted on this device. Nothing is uploaded. Comments and formatting are not kept, and TOML cannot hold empty values.': 'Перетворено на цьому пристрої. Нічого не надсилається. Коментарі та форматування не зберігаються, а TOML не може містити порожніх значень.',
  'Not valid {format}: {detail}': 'Недійсний {format}: {detail}',
  'Could not write {format}: {detail}': 'Не вдалося записати {format}: {detail}',
  'Could not convert: {detail}': 'Не вдалося перетворити: {detail}',
  'That is too large to convert here (over 500 KB of text).': 'Це завелике для перетворення тут (понад 500 КБ тексту).',
  'CSV needs a list of objects, like [{"a":1},{"a":2}], or a list of lists.': 'CSV потрібен список об’єктів, наприклад [{"a":1},{"a":2}], або список списків.',
  'TOML needs an object at the top level, like {"name": "value"}. A list or a single value cannot be written as TOML.': 'TOML потребує об’єкта на верхньому рівні, наприклад {"name": "value"}. Список або одне значення не можна записати як TOML.',
  'The root element name must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Назва кореневого елемента має починатися з літери та містити лише літери, цифри, крапки, дефіси й підкреслення.',
  'XML element and attribute names must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Імена елементів і атрибутів XML мають починатися з літери й містити лише літери, цифри, крапки, дефіси та підкреслення.',
  'TOML cannot hold an empty value inside a list.': 'TOML не може містити порожнє значення всередині списку.',
};
