type Dict = Readonly<Record<string, string>>;

/** yaml page texts: English text -> translation. */
export const dict: Dict = {
  'Direction': 'Направление',
  'YAML to JSON': 'YAML в JSON',
  'JSON to YAML': 'JSON в YAML',
  'YAML input': 'Входной YAML',
  'JSON input': 'Входной JSON',
  '{n} YAML documents were found, so the result is an array.': 'Найдено документов YAML: {n}, поэтому результат — массив.',
  'Converted on this device. Anchors and aliases are expanded, and comments are dropped.': 'Преобразовано на этом устройстве. Якоря и псевдонимы раскрываются, комментарии отбрасываются.',
  'That is too large to convert here (over 200 KB of text).': 'Слишком большой объём для конвертации здесь (более 200 КБ текста).',
  'Too many aliases: this looks like an alias bomb, so it was not expanded.': 'Слишком много псевдонимов: похоже на бомбу псевдонимов, поэтому они не раскрыты.',
  'Could not convert that.': 'Не удалось это преобразовать.',
};
