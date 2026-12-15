type Dict = Readonly<Record<string, string>>;

/** yaml page texts: English text -> translation. */
export const dict: Dict = {
  'Direction': 'Richtung',
  'YAML to JSON': 'YAML in JSON',
  'JSON to YAML': 'JSON in YAML',
  'YAML input': 'YAML-Eingabe',
  'JSON input': 'JSON-Eingabe',
  '{n} YAML documents were found, so the result is an array.': '{n} YAML-Dokumente gefunden, daher ist das Ergebnis ein Array.',
  'Converted on this device. Anchors and aliases are expanded, and comments are dropped.': 'Auf diesem Gerät umgewandelt. Anker und Aliase werden aufgelöst, Kommentare entfallen.',
  'That is too large to convert here (over 200 KB of text).': 'Das ist zu groß für die Umwandlung hier (über 200 KB Text).',
  'Too many aliases: this looks like an alias bomb, so it was not expanded.': 'Zu viele Aliase: Das sieht nach einer Alias-Bombe aus, daher wurde nicht aufgelöst.',
  'Could not convert that.': 'Das ließ sich nicht umwandeln.',
};
