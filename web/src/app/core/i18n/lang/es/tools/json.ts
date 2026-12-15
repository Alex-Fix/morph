type Dict = Readonly<Record<string, string>>;

/** json page texts: English text -> translation. */
export const dict: Dict = {
  'Pretty': 'Legible',
  'Minify': 'Minificado',
  'Indent': 'Sangría',
  '2 spaces': '2 espacios',
  '4 spaces': '4 espacios',
  'Tab': 'Tabulación',
  'JSON input': 'Entrada JSON',
  'Save file': 'Guardar archivo',
  'Formatted JSON': 'JSON formateado',
  'The formatted result appears here once the JSON is valid.': 'El resultado formateado aparecerá aquí cuando el JSON sea válido.',
  'Valid JSON': 'JSON válido',
  '{inB} B to {outB} B · done on this device in {ms} ms': '{inB} B a {outB} B · hecho en este dispositivo en {ms} ms',
  'This is not valid JSON.': 'Esto no es un JSON válido.',
  'The JSON ends too early. Check for a missing closing bracket, brace or quote.': 'El JSON termina demasiado pronto. Comprueba si falta un corchete, una llave o unas comillas de cierre.',
  'Paste or choose some JSON to format it.': 'Pega o elige un JSON para formatearlo.',
  'This is not valid JSON. Check line {line}, column {column}.': 'Esto no es un JSON válido. Revisa la línea {line}, columna {column}.',
};
