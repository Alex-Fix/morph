type Dict = Readonly<Record<string, string>>;

/** data page texts: English text -> translation. */
export const dict: Dict = {
  'Convert from': 'Converter de',
  'Swap formats': 'Trocar os formatos',
  'Detect numbers, true/false and empty values': 'Detectar números, true/false e valores vazios',
  'First row has the column names': 'A primeira linha tem os nomes das colunas',
  'Delimiter': 'Delimitador',
  'Read and write XML attributes': 'Ler e gravar atributos XML',
  'Root element': 'Elemento raiz',
  'Detect format': 'Detectar formato',
  '{format} input': 'Entrada {format}',
  'Converted on this device. Nothing is uploaded. Comments and formatting are not kept, and TOML cannot hold empty values.': 'Convertido neste dispositivo. Nada é enviado. Comentários e formatação não são mantidos, e o TOML não aceita valores vazios.',
  'Not valid {format}: {detail}': '{format} inválido: {detail}',
  'Could not write {format}: {detail}': 'Não foi possível gravar {format}: {detail}',
  'Could not convert: {detail}': 'Não foi possível converter: {detail}',
  'That is too large to convert here (over 500 KB of text).': 'Isso é grande demais para converter aqui (mais de 500 KB de texto).',
  'CSV needs a list of objects, like [{"a":1},{"a":2}], or a list of lists.': 'CSV precisa de uma lista de objetos, como [{"a":1},{"a":2}], ou uma lista de listas.',
  'TOML needs an object at the top level, like {"name": "value"}. A list or a single value cannot be written as TOML.': 'TOML precisa de um objeto no nível superior, como {"name": "value"}. Uma lista ou um valor único não pode ser gravado como TOML.',
  'The root element name must start with a letter and use only letters, digits, dots, dashes and underscores.': 'O nome do elemento raiz deve começar com uma letra e usar apenas letras, dígitos, pontos, hífens e sublinhados.',
  'XML element and attribute names must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Os nomes de elementos e atributos XML devem começar com uma letra e usar apenas letras, dígitos, pontos, hifens e sublinhados.',
  'TOML cannot hold an empty value inside a list.': 'TOML não aceita um valor vazio dentro de uma lista.',
};
