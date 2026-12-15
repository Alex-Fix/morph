type Dict = Readonly<Record<string, string>>;

/** yaml page texts: English text -> translation. */
export const dict: Dict = {
  'Direction': 'Напрямок',
  'YAML to JSON': 'YAML у JSON',
  'JSON to YAML': 'JSON у YAML',
  'YAML input': 'Вхідний YAML',
  'JSON input': 'Вхідний JSON',
  '{n} YAML documents were found, so the result is an array.': 'Знайдено документів YAML: {n}, тому результат є масивом.',
  'Converted on this device. Anchors and aliases are expanded, and comments are dropped.': 'Перетворено на цьому пристрої. Якорі й псевдоніми розгортаються, коментарі відкидаються.',
  'That is too large to convert here (over 200 KB of text).': 'Занадто велике для перетворення тут (понад 200 КБ тексту).',
  'Too many aliases: this looks like an alias bomb, so it was not expanded.': 'Забагато псевдонімів: схоже на бомбу псевдонімів, тому їх не розгорнуто.',
  'Could not convert that.': 'Не вдалося це перетворити.',
};
