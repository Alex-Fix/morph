type Dict = Readonly<Record<string, string>>;

/** json page texts: English text -> translation. */
export const dict: Dict = {
  'Pretty': 'Lisible',
  'Minify': 'Minifié',
  'Indent': 'Indentation',
  '2 spaces': '2 espaces',
  '4 spaces': '4 espaces',
  'Tab': 'Tabulation',
  'JSON input': 'Saisie JSON',
  'Save file': 'Enregistrer le fichier',
  'Formatted JSON': 'JSON formaté',
  'The formatted result appears here once the JSON is valid.': 'Le résultat formaté apparaîtra ici dès que le JSON sera valide.',
  'Valid JSON': 'JSON valide',
  '{inB} B to {outB} B · done on this device in {ms} ms': '{inB} o vers {outB} o · fait sur cet appareil en {ms} ms',
  'This is not valid JSON.': 'Ce n’est pas un JSON valide.',
  'The JSON ends too early. Check for a missing closing bracket, brace or quote.': 'Le JSON se termine trop tôt. Vérifiez qu’il ne manque pas un crochet, une accolade ou des guillemets de fermeture.',
  'Paste or choose some JSON to format it.': 'Collez ou choisissez du JSON pour le formater.',
  'This is not valid JSON. Check line {line}, column {column}.': 'Ce JSON n’est pas valide. Vérifiez la ligne {line}, colonne {column}.',
};
