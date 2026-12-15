type Dict = Readonly<Record<string, string>>;

/** json page texts: English text -> translation. */
export const dict: Dict = {
  'Pretty': 'Legível',
  'Minify': 'Minificado',
  'Indent': 'Recuo',
  '2 spaces': '2 espaços',
  '4 spaces': '4 espaços',
  'Tab': 'Tabulação',
  'JSON input': 'Entrada JSON',
  'Save file': 'Salvar arquivo',
  'Formatted JSON': 'JSON formatado',
  'The formatted result appears here once the JSON is valid.': 'O resultado formatado aparece aqui quando o JSON for válido.',
  'Valid JSON': 'JSON válido',
  '{inB} B to {outB} B · done on this device in {ms} ms': '{inB} B para {outB} B · feito neste dispositivo em {ms} ms',
  'This is not valid JSON.': 'Isto não é um JSON válido.',
  'The JSON ends too early. Check for a missing closing bracket, brace or quote.': 'O JSON termina cedo demais. Verifique se falta um colchete, uma chave ou aspas de fechamento.',
  'Paste or choose some JSON to format it.': 'Cole ou escolha um JSON para formatá-lo.',
  'This is not valid JSON. Check line {line}, column {column}.': 'Isto não é um JSON válido. Confira a linha {line}, coluna {column}.',
};
