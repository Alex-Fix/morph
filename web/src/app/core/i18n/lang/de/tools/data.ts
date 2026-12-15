type Dict = Readonly<Record<string, string>>;

/** data page texts: English text -> translation. */
export const dict: Dict = {
  'Convert from': 'Umwandeln von',
  'Swap formats': 'Formate tauschen',
  'Detect numbers, true/false and empty values': 'Zahlen, true/false und leere Werte erkennen',
  'First row has the column names': 'Erste Zeile enthält die Spaltennamen',
  'Delimiter': 'Trennzeichen',
  'Read and write XML attributes': 'XML-Attribute lesen und schreiben',
  'Root element': 'Wurzelelement',
  'Detect format': 'Format erkennen',
  '{format} input': '{format}-Eingabe',
  'Converted on this device. Nothing is uploaded. Comments and formatting are not kept, and TOML cannot hold empty values.': 'Auf diesem Gerät umgewandelt. Nichts wird hochgeladen. Kommentare und Formatierung bleiben nicht erhalten, und TOML kann keine leeren Werte speichern.',
  'Not valid {format}: {detail}': 'Ungültiges {format}: {detail}',
  'Could not write {format}: {detail}': '{format} konnte nicht geschrieben werden: {detail}',
  'Could not convert: {detail}': 'Umwandlung nicht möglich: {detail}',
  'That is too large to convert here (over 500 KB of text).': 'Das ist zu groß für die Umwandlung hier (über 500 KB Text).',
  'CSV needs a list of objects, like [{"a":1},{"a":2}], or a list of lists.': 'CSV braucht eine Liste von Objekten, etwa [{"a":1},{"a":2}], oder eine Liste von Listen.',
  'TOML needs an object at the top level, like {"name": "value"}. A list or a single value cannot be written as TOML.': 'TOML braucht auf oberster Ebene ein Objekt, etwa {"name": "value"}. Eine Liste oder ein einzelner Wert lässt sich nicht als TOML schreiben.',
  'The root element name must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Der Name des Wurzelelements muss mit einem Buchstaben beginnen und darf nur Buchstaben, Ziffern, Punkte, Bindestriche und Unterstriche enthalten.',
  'XML element and attribute names must start with a letter and use only letters, digits, dots, dashes and underscores.': 'XML-Element- und Attributnamen müssen mit einem Buchstaben beginnen und dürfen nur Buchstaben, Ziffern, Punkte, Bindestriche und Unterstriche enthalten.',
  'TOML cannot hold an empty value inside a list.': 'TOML kann in einer Liste keinen leeren Wert enthalten.',
};
