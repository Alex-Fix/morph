type Dict = Readonly<Record<string, string>>;

/** data page texts: English text -> translation. */
export const dict: Dict = {
  'Convert from': 'Konwertuj z',
  'Swap formats': 'Zamień formaty miejscami',
  'Detect numbers, true/false and empty values': 'Rozpoznawaj liczby, prawda/fałsz i puste wartości',
  'First row has the column names': 'Pierwszy wiersz zawiera nazwy kolumn',
  'Delimiter': 'Separator',
  'Read and write XML attributes': 'Odczytuj i zapisuj atrybuty XML',
  'Root element': 'Element główny',
  'Detect format': 'Wykryj format',
  '{format} input': 'Dane wejściowe {format}',
  'Converted on this device. Nothing is uploaded. Comments and formatting are not kept, and TOML cannot hold empty values.': 'Przekonwertowano na tym urządzeniu. Nic nie jest wysyłane. Komentarze i formatowanie nie są zachowywane, a TOML nie przechowuje pustych wartości.',
  'Not valid {format}: {detail}': 'Niepoprawny {format}: {detail}',
  'Could not write {format}: {detail}': 'Nie udało się zapisać {format}: {detail}',
  'Could not convert: {detail}': 'Nie udało się przekonwertować: {detail}',
  'That is too large to convert here (over 500 KB of text).': 'To za duże do konwersji tutaj (ponad 500 KB tekstu).',
  'CSV needs a list of objects, like [{"a":1},{"a":2}], or a list of lists.': 'CSV wymaga listy obiektów, np. [{"a":1},{"a":2}], albo listy list.',
  'TOML needs an object at the top level, like {"name": "value"}. A list or a single value cannot be written as TOML.': 'TOML wymaga obiektu na najwyższym poziomie, np. {"name": "value"}. Lista ani pojedyncza wartość nie mogą być zapisane jako TOML.',
  'The root element name must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Nazwa elementu głównego musi zaczynać się od litery i zawierać tylko litery, cyfry, kropki, myślniki i podkreślenia.',
  'XML element and attribute names must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Nazwy elementów i atrybutów XML muszą zaczynać się od litery i mogą zawierać tylko litery, cyfry, kropki, myślniki i podkreślenia.',
  'TOML cannot hold an empty value inside a list.': 'TOML nie może przechowywać pustej wartości w liście.',
};
