type Dict = Readonly<Record<string, string>>;

/** yaml page texts: English text -> translation. */
export const dict: Dict = {
  'Direction': 'Yön',
  'YAML to JSON': 'YAML’den JSON’a',
  'JSON to YAML': 'JSON’dan YAML’a',
  'YAML input': 'YAML girdisi',
  'JSON input': 'JSON girdisi',
  '{n} YAML documents were found, so the result is an array.': '{n} YAML belgesi bulundu, bu yüzden sonuç bir dizidir.',
  'Converted on this device. Anchors and aliases are expanded, and comments are dropped.': 'Bu cihazda dönüştürüldü. Bağlantı noktaları ve takma adlar açılır, yorumlar atılır.',
  'That is too large to convert here (over 200 KB of text).': 'Bu, burada dönüştürülemeyecek kadar büyük (200 KB’tan fazla metin).',
  'Too many aliases: this looks like an alias bomb, so it was not expanded.': 'Çok fazla takma ad: bir takma ad bombasına benziyor, bu yüzden açılmadı.',
  'Could not convert that.': 'Bu dönüştürülemedi.',
};
