type Dict = Readonly<Record<string, string>>;

/** yaml page texts: English text -> translation. */
export const dict: Dict = {
  'Direction': 'Direzione',
  'YAML to JSON': 'YAML in JSON',
  'JSON to YAML': 'JSON in YAML',
  'YAML input': 'Input YAML',
  'JSON input': 'Input JSON',
  '{n} YAML documents were found, so the result is an array.': 'Trovati {n} documenti YAML, quindi il risultato è un array.',
  'Converted on this device. Anchors and aliases are expanded, and comments are dropped.': 'Convertito su questo dispositivo. Ancore e alias vengono espansi e i commenti eliminati.',
  'That is too large to convert here (over 200 KB of text).': 'È troppo grande per essere convertito qui (oltre 200 KB di testo).',
  'Too many aliases: this looks like an alias bomb, so it was not expanded.': 'Troppi alias: sembra una bomba di alias, quindi non è stato espanso.',
  'Could not convert that.': 'Impossibile convertire.',
};
