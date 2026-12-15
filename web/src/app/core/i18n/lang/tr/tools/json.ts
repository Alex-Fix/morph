type Dict = Readonly<Record<string, string>>;

/** json page texts: English text -> translation. */
export const dict: Dict = {
  'Pretty': 'Okunaklı',
  'Minify': 'Küçültülmüş',
  'Indent': 'Girinti',
  '2 spaces': '2 boşluk',
  '4 spaces': '4 boşluk',
  'Tab': 'Sekme',
  'JSON input': 'JSON girdisi',
  'Save file': 'Dosyayı kaydet',
  'Formatted JSON': 'Biçimlendirilmiş JSON',
  'The formatted result appears here once the JSON is valid.': 'Biçimlendirilmiş sonuç, JSON geçerli olduğunda burada görünür.',
  'Valid JSON': 'Geçerli JSON',
  '{inB} B to {outB} B · done on this device in {ms} ms': '{inB} B’tan {outB} B’a · bu cihazda {ms} ms içinde yapıldı',
  'This is not valid JSON.': 'Bu geçerli bir JSON değil.',
  'The JSON ends too early. Check for a missing closing bracket, brace or quote.': 'JSON çok erken bitiyor. Eksik bir kapanış parantezi, küme parantezi veya tırnak olup olmadığını kontrol edin.',
  'Paste or choose some JSON to format it.': 'Biçimlendirmek için JSON yapıştırın veya seçin.',
  'This is not valid JSON. Check line {line}, column {column}.': 'Bu geçerli bir JSON değil. {line}. satır, {column}. sütunu kontrol edin.',
};
