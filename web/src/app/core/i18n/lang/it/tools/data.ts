type Dict = Readonly<Record<string, string>>;

/** data page texts: English text -> translation. */
export const dict: Dict = {
  'Convert from': 'Converti da',
  'Swap formats': 'Scambia i formati',
  'Detect numbers, true/false and empty values': 'Rileva numeri, true/false e valori vuoti',
  'First row has the column names': 'La prima riga contiene i nomi delle colonne',
  'Delimiter': 'Delimitatore',
  'Read and write XML attributes': 'Leggi e scrivi gli attributi XML',
  'Root element': 'Elemento radice',
  'Detect format': 'Rileva formato',
  '{format} input': 'Input {format}',
  'Converted on this device. Nothing is uploaded. Comments and formatting are not kept, and TOML cannot hold empty values.': 'Convertito su questo dispositivo. Non viene caricato nulla. Commenti e formattazione non vengono conservati e TOML non può contenere valori vuoti.',
  'Not valid {format}: {detail}': '{format} non valido: {detail}',
  'Could not write {format}: {detail}': 'Impossibile scrivere {format}: {detail}',
  'Could not convert: {detail}': 'Impossibile convertire: {detail}',
  'That is too large to convert here (over 500 KB of text).': 'È troppo grande per essere convertito qui (oltre 500 KB di testo).',
  'CSV needs a list of objects, like [{"a":1},{"a":2}], or a list of lists.': 'CSV richiede un elenco di oggetti, come [{"a":1},{"a":2}], o un elenco di elenchi.',
  'TOML needs an object at the top level, like {"name": "value"}. A list or a single value cannot be written as TOML.': 'TOML richiede un oggetto al livello principale, come {"name": "value"}. Un elenco o un valore singolo non può essere scritto come TOML.',
  'The root element name must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Il nome dell’elemento radice deve iniziare con una lettera e usare solo lettere, cifre, punti, trattini e trattini bassi.',
  'XML element and attribute names must start with a letter and use only letters, digits, dots, dashes and underscores.': 'I nomi di elementi e attributi XML devono iniziare con una lettera e usare solo lettere, cifre, punti, trattini e trattini bassi.',
  'TOML cannot hold an empty value inside a list.': 'TOML non può contenere un valore vuoto in un elenco.',
};
