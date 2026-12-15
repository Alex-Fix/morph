type Dict = Readonly<Record<string, string>>;

/** data page texts: English text -> translation. */
export const dict: Dict = {
  'Convert from': 'Şundan dönüştür',
  'Swap formats': 'Biçimleri değiştir',
  'Detect numbers, true/false and empty values': 'Sayıları, true/false ve boş değerleri algıla',
  'First row has the column names': 'İlk satırda sütun adları var',
  'Delimiter': 'Ayırıcı',
  'Read and write XML attributes': 'XML özniteliklerini oku ve yaz',
  'Root element': 'Kök öğe',
  'Detect format': 'Biçimi algıla',
  '{format} input': '{format} girdisi',
  'Converted on this device. Nothing is uploaded. Comments and formatting are not kept, and TOML cannot hold empty values.': 'Bu cihazda dönüştürüldü. Hiçbir şey yüklenmez. Yorumlar ve biçimlendirme korunmaz, TOML boş değerleri tutamaz.',
  'Not valid {format}: {detail}': 'Geçersiz {format}: {detail}',
  'Could not write {format}: {detail}': '{format} yazılamadı: {detail}',
  'Could not convert: {detail}': 'Dönüştürülemedi: {detail}',
  'That is too large to convert here (over 500 KB of text).': 'Bu, burada dönüştürmek için çok büyük (500 KB üzerinde metin).',
  'CSV needs a list of objects, like [{"a":1},{"a":2}], or a list of lists.': 'CSV için nesne listesi, örneğin [{"a":1},{"a":2}], ya da liste listesi gerekir.',
  'TOML needs an object at the top level, like {"name": "value"}. A list or a single value cannot be written as TOML.': 'TOML için en üst düzeyde bir nesne gerekir, örneğin {"name": "value"}. Liste veya tek bir değer TOML olarak yazılamaz.',
  'The root element name must start with a letter and use only letters, digits, dots, dashes and underscores.': 'Kök öğe adı bir harfle başlamalı ve yalnızca harf, rakam, nokta, tire ve alt çizgi içermelidir.',
  'XML element and attribute names must start with a letter and use only letters, digits, dots, dashes and underscores.': 'XML öğe ve öznitelik adları bir harfle başlamalı ve yalnızca harf, rakam, nokta, tire ve alt çizgi içermelidir.',
  'TOML cannot hold an empty value inside a list.': 'TOML bir listenin içinde boş değer tutamaz.',
};
