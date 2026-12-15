type Dict = Readonly<Record<string, string>>;

/** json page texts: English text -> translation. */
export const dict: Dict = {
  'Pretty': 'Leggibile',
  'Minify': 'Minificato',
  'Indent': 'Rientro',
  '2 spaces': '2 spazi',
  '4 spaces': '4 spazi',
  'Tab': 'Tabulazione',
  'JSON input': 'Input JSON',
  'Save file': 'Salva file',
  'Formatted JSON': 'JSON formattato',
  'The formatted result appears here once the JSON is valid.': 'Il risultato formattato apparirà qui quando il JSON sarà valido.',
  'Valid JSON': 'JSON valido',
  '{inB} B to {outB} B · done on this device in {ms} ms': '{inB} B in {outB} B · fatto su questo dispositivo in {ms} ms',
  'This is not valid JSON.': 'Questo non è un JSON valido.',
  'The JSON ends too early. Check for a missing closing bracket, brace or quote.': 'Il JSON termina troppo presto. Controlla se manca una parentesi, una graffa o delle virgolette di chiusura.',
  'Paste or choose some JSON to format it.': 'Incolla o scegli del JSON per formattarlo.',
  'This is not valid JSON. Check line {line}, column {column}.': 'Questo non è un JSON valido. Controlla la riga {line}, colonna {column}.',
};
