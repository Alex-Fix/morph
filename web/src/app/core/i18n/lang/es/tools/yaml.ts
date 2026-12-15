type Dict = Readonly<Record<string, string>>;

/** yaml page texts: English text -> translation. */
export const dict: Dict = {
  'Direction': 'Dirección',
  'YAML to JSON': 'YAML a JSON',
  'JSON to YAML': 'JSON a YAML',
  'YAML input': 'Entrada YAML',
  'JSON input': 'Entrada JSON',
  '{n} YAML documents were found, so the result is an array.': 'Se encontraron {n} documentos YAML, así que el resultado es un arreglo.',
  'Converted on this device. Anchors and aliases are expanded, and comments are dropped.': 'Convertido en este dispositivo. Los anclajes y alias se expanden y los comentarios se descartan.',
  'That is too large to convert here (over 200 KB of text).': 'Es demasiado grande para convertirlo aquí (más de 200 KB de texto).',
  'Too many aliases: this looks like an alias bomb, so it was not expanded.': 'Demasiados alias: parece una bomba de alias, así que no se expandió.',
  'Could not convert that.': 'No se pudo convertir.',
};
