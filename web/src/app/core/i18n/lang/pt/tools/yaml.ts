type Dict = Readonly<Record<string, string>>;

/** yaml page texts: English text -> translation. */
export const dict: Dict = {
  'Direction': 'Direção',
  'YAML to JSON': 'YAML para JSON',
  'JSON to YAML': 'JSON para YAML',
  'YAML input': 'Entrada YAML',
  'JSON input': 'Entrada JSON',
  '{n} YAML documents were found, so the result is an array.': 'Foram encontrados {n} documentos YAML, então o resultado é uma matriz.',
  'Converted on this device. Anchors and aliases are expanded, and comments are dropped.': 'Convertido neste dispositivo. Âncoras e aliases são expandidos e os comentários são descartados.',
  'That is too large to convert here (over 200 KB of text).': 'Isso é grande demais para converter aqui (mais de 200 KB de texto).',
  'Too many aliases: this looks like an alias bomb, so it was not expanded.': 'Aliases demais: parece uma bomba de aliases, então não foi expandido.',
  'Could not convert that.': 'Não foi possível converter isso.',
};
