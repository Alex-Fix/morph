type Dict = Readonly<Record<string, string>>;

/** json page texts: English text -> translation. */
export const dict: Dict = {
  'Pretty': 'Czytelny',
  'Minify': 'Zminimalizowany',
  'Indent': 'Wcięcie',
  '2 spaces': '2 spacje',
  '4 spaces': '4 spacje',
  'Tab': 'Tabulator',
  'JSON input': 'Dane JSON',
  'Save file': 'Zapisz plik',
  'Formatted JSON': 'Sformatowany JSON',
  'The formatted result appears here once the JSON is valid.': 'Sformatowany wynik pojawi się tutaj, gdy JSON będzie poprawny.',
  'Valid JSON': 'Poprawny JSON',
  '{inB} B to {outB} B · done on this device in {ms} ms': '{inB} B na {outB} B · gotowe na tym urządzeniu w {ms} ms',
  'This is not valid JSON.': 'To nie jest poprawny JSON.',
  'The JSON ends too early. Check for a missing closing bracket, brace or quote.': 'JSON kończy się za wcześnie. Sprawdź, czy nie brakuje nawiasu zamykającego, klamry lub cudzysłowu.',
  'Paste or choose some JSON to format it.': 'Wklej lub wybierz JSON, aby go sformatować.',
  'This is not valid JSON. Check line {line}, column {column}.': 'To nie jest poprawny JSON. Sprawdź wiersz {line}, kolumnę {column}.',
};
