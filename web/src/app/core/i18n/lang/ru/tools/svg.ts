type Dict = Readonly<Record<string, string>>;

/** svg page texts: English text -> translation. */
export const dict: Dict = {
  'Decimal places': 'Знаков после запятой',
  'What to remove': 'Что удалить',
  'Comments and editor data': 'Комментарии и данные редактора',
  'Untick this if other pages link to parts of the file, like logo.svg#icon': 'Снимите отметку, если другие страницы ссылаются на части файла, например logo.svg#icon',
  'Unused ids': 'Неиспользуемые идентификаторы',
  'Scripts and event handlers': 'Скрипты и обработчики событий',
  'Title and description (screen readers use them)': 'Заголовок и описание (их используют программы экранного доступа)',
  'SVG code': 'Код SVG',
  'Optimized': 'Оптимизировано',
  'Save SVG': 'Сохранить SVG',
  'Optimized SVG code': 'Оптимизированный код SVG',
  '{n}% smaller. Done on this device; nothing is uploaded.': 'На {n}% меньше. Выполнено на этом устройстве; ничего не загружается.',
  'Before': 'До',
  'After': 'После',
  'The SVG before optimizing': 'SVG до оптимизации',
  'The SVG after optimizing': 'SVG после оптимизации',
  'Compare the two pictures before you use the result: rounding more decimals makes files smaller but can shift fine details.': 'Сравните оба изображения, прежде чем использовать результат: округление до меньшего числа знаков уменьшает файлы, но может сместить мелкие детали.',
  'Paste or choose an SVG to optimize it.': 'Вставьте или выберите SVG, чтобы оптимизировать его.',
  'This SVG is too large for this page (limit 2 MB).': 'Этот SVG слишком велик для этой страницы (лимит 2 МБ).',
  'SVG files that define their own entities are not supported.': 'SVG-файлы, которые определяют собственные сущности, не поддерживаются.',
  'This is not a valid SVG. Check that it starts with <svg> and every tag is closed.': 'Это недопустимый SVG. Убедитесь, что он начинается с <svg> и все теги закрыты.',
  'Could not optimize this SVG.': 'Не удалось оптимизировать этот SVG.',
  'This file could not be read.': 'Не удалось прочитать этот файл.',
};
