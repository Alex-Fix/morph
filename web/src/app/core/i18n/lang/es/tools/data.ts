type Dict = Readonly<Record<string, string>>;

/** data page texts: English text -> translation. */
export const dict: Dict = {
  'Convert from': 'Convertir desde',
  'Swap formats': 'Intercambiar formatos',
  'Detect numbers, true/false and empty values': 'Detectar números, true/false y valores vacíos',
  'First row has the column names': 'La primera fila tiene los nombres de columna',
  'Delimiter': 'Delimitador',
  'Read and write XML attributes': 'Leer y escribir atributos XML',
  'Root element': 'Elemento raíz',
  'Detect format': 'Detectar formato',
  '{format} input': 'Entrada {format}',
  'Converted on this device. Nothing is uploaded. Comments and formatting are not kept, and TOML cannot hold empty values.': 'Convertido en este dispositivo. No se sube nada. Los comentarios y el formato no se conservan, y TOML no admite valores vacíos.',
  'Not valid {format}: {detail}': '{format} no válido: {detail}',
  'Could not write {format}: {detail}': 'No se pudo escribir {format}: {detail}',
  'Could not convert: {detail}': 'No se pudo convertir: {detail}',
  'That is too large to convert here (over 500 KB of text).': 'Es demasiado grande para convertirlo aquí (más de 500 KB de texto).',
  'CSV needs a list of objects, like [{"a":1},{"a":2}], or a list of lists.': 'CSV necesita una lista de objetos, como [{"a":1},{"a":2}], o una lista de listas.',
  'TOML needs an object at the top level, like {"name": "value"}. A list or a single value cannot be written as TOML.': 'TOML necesita un objeto en el nivel superior, como {"name": "value"}. Una lista o un valor suelto no se puede escribir como TOML.',
  'The root element name must start with a letter and use only letters, digits, dots, dashes and underscores.': 'El nombre del elemento raíz debe empezar por una letra y usar solo letras, dígitos, puntos, guiones y guiones bajos.',
  'XML element and attribute names must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Los nombres de elementos y atributos XML deben empezar con una letra y usar solo letras, dígitos, puntos, guiones y guiones bajos.',
  'TOML cannot hold an empty value inside a list.': 'TOML no admite un valor vacío dentro de una lista.',
};
