type Dict = Readonly<Record<string, string>>;

/** encode page texts: English text -> translation. */
export const dict: Dict = {
  'Encode': 'Kodla',
  'Decode': 'Kodu çöz',
  'Input text': 'Girdi metni',
  'Use as input': 'Girdi olarak kullan',
  'Something went wrong.': 'Bir şeyler ters gitti.',
  'Converted on this device. URL uses component encoding (spaces become %20), and decoding turns + into a space; HTML handles the five special characters and common named and numeric entities; Hex works on UTF-8 bytes.': 'Dönüştürme bu cihazda yapılır. URL bileşen kodlaması kullanır (boşluklar %20 olur) ve kodu çözerken + boşluğa dönüşür; HTML beş özel karakteri ve yaygın adlandırılmış ve sayısal varlıkları işler; Hex UTF-8 baytlarıyla çalışır.',
  'This text has a broken emoji or symbol (half of a surrogate pair), which cannot be URL encoded.': 'Bu metinde URL olarak kodlanamayan bozuk bir emoji veya simge (vekil çiftin yarısı) var.',
  'This is not valid URL encoding (a % sign is not followed by two hex digits, or the bytes are not UTF-8).': 'Bu geçerli bir URL kodlaması değil (% işaretinden sonra iki onaltılık basamak yok veya baytlar UTF-8 değil).',
  'Hex text needs pairs of digits 0-9 and a-f, for example "48 65 6c 6c 6f".': 'Onaltılık metin 0-9 ve a-f rakam çiftleri gerektirir, örneğin "48 65 6c 6c 6f".',
  'These bytes are not valid UTF-8 text.': 'Bu baytlar geçerli bir UTF-8 metni değil.',
};
