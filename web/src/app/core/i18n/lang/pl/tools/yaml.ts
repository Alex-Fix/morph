type Dict = Readonly<Record<string, string>>;

/** yaml page texts: English text -> translation. */
export const dict: Dict = {
  'Direction': 'Kierunek',
  'YAML to JSON': 'YAML na JSON',
  'JSON to YAML': 'JSON na YAML',
  'YAML input': 'Dane YAML',
  'JSON input': 'Dane JSON',
  '{n} YAML documents were found, so the result is an array.': 'Znaleziono dokumentów YAML: {n}, więc wynikiem jest tablica.',
  'Converted on this device. Anchors and aliases are expanded, and comments are dropped.': 'Przekonwertowano na tym urządzeniu. Kotwice i aliasy są rozwijane, a komentarze pomijane.',
  'That is too large to convert here (over 200 KB of text).': 'To za duże do konwersji tutaj (ponad 200 KB tekstu).',
  'Too many aliases: this looks like an alias bomb, so it was not expanded.': 'Za dużo aliasów: wygląda to na bombę aliasów, więc nie rozwinięto ich.',
  'Could not convert that.': 'Nie udało się tego przekonwertować.',
};
