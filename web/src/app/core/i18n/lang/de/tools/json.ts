type Dict = Readonly<Record<string, string>>;

/** json page texts: English text -> translation. */
export const dict: Dict = {
  'Pretty': 'Formatiert',
  'Minify': 'Minimiert',
  'Indent': 'Einzug',
  '2 spaces': '2 Leerzeichen',
  '4 spaces': '4 Leerzeichen',
  'Tab': 'Tabulator',
  'JSON input': 'JSON-Eingabe',
  'Save file': 'Datei speichern',
  'Formatted JSON': 'Formatiertes JSON',
  'The formatted result appears here once the JSON is valid.': 'Das formatierte Ergebnis erscheint hier, sobald das JSON gültig ist.',
  'Valid JSON': 'Gültiges JSON',
  '{inB} B to {outB} B · done on this device in {ms} ms': '{inB} B zu {outB} B · auf diesem Gerät in {ms} ms erledigt',
  'This is not valid JSON.': 'Das ist kein gültiges JSON.',
  'The JSON ends too early. Check for a missing closing bracket, brace or quote.': 'Das JSON endet zu früh. Auf fehlende schließende Klammer, geschweifte Klammer oder Anführungszeichen prüfen.',
  'Paste or choose some JSON to format it.': 'JSON einfügen oder auswählen, um es zu formatieren.',
  'This is not valid JSON. Check line {line}, column {column}.': 'Das ist kein gültiges JSON. Zeile {line}, Spalte {column} prüfen.',
};
