type Dict = Readonly<Record<string, string>>;

/** svg page texts: English text -> translation. */
export const dict: Dict = {
  'Decimal places': 'Знаків після коми',
  'What to remove': 'Що видалити',
  'Comments and editor data': 'Коментарі та дані редактора',
  'Untick this if other pages link to parts of the file, like logo.svg#icon': 'Зніміть позначку, якщо інші сторінки посилаються на частини файлу, наприклад logo.svg#icon',
  'Unused ids': 'Невикористані ідентифікатори',
  'Scripts and event handlers': 'Скрипти та обробники подій',
  'Title and description (screen readers use them)': 'Заголовок і опис (їх використовують засоби читання з екрана)',
  'SVG code': 'Код SVG',
  'Optimized': 'Оптимізований',
  'Save SVG': 'Зберегти SVG',
  'Optimized SVG code': 'Оптимізований код SVG',
  '{n}% smaller. Done on this device; nothing is uploaded.': 'На {n}% менше. Виконано на цьому пристрої; нічого не надсилається.',
  'Before': 'До',
  'After': 'Після',
  'The SVG before optimizing': 'SVG до оптимізації',
  'The SVG after optimizing': 'SVG після оптимізації',
  'Compare the two pictures before you use the result: rounding more decimals makes files smaller but can shift fine details.': 'Порівняйте обидва зображення перед використанням результату: округлення до меншої кількості знаків зменшує файли, але може змінити дрібні деталі.',
  'Paste or choose an SVG to optimize it.': 'Вставте або виберіть SVG, щоб оптимізувати його.',
  'This SVG is too large for this page (limit 2 MB).': 'Цей SVG завеликий для цієї сторінки (ліміт 2 МБ).',
  'SVG files that define their own entities are not supported.': 'SVG-файли, що визначають власні сутності, не підтримуються.',
  'This is not a valid SVG. Check that it starts with <svg> and every tag is closed.': 'Це некоректний SVG. Перевірте, що він починається з <svg> і всі теги закриті.',
  'Could not optimize this SVG.': 'Не вдалося оптимізувати цей SVG.',
  'This file could not be read.': 'Не вдалося прочитати цей файл.',
};
