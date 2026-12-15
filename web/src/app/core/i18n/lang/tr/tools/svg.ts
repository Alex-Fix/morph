type Dict = Readonly<Record<string, string>>;

/** svg page texts: English text -> translation. */
export const dict: Dict = {
  'Decimal places': 'Ondalık basamak',
  'What to remove': 'Kaldırılacaklar',
  'Comments and editor data': 'Yorumlar ve düzenleyici verileri',
  'Untick this if other pages link to parts of the file, like logo.svg#icon': 'Başka sayfalar dosyanın bölümlerine bağlanıyorsa (ör. logo.svg#icon) bunun işaretini kaldırın',
  'Unused ids': 'Kullanılmayan kimlikler',
  'Scripts and event handlers': 'Betikler ve olay işleyicileri',
  'Title and description (screen readers use them)': 'Başlık ve açıklama (ekran okuyucular kullanır)',
  'SVG code': 'SVG kodu',
  'Optimized': 'Optimize edilmiş',
  'Save SVG': 'SVG olarak kaydet',
  'Optimized SVG code': 'Optimize edilmiş SVG kodu',
  '{n}% smaller. Done on this device; nothing is uploaded.': '%{n} daha küçük. Bu cihazda yapıldı; hiçbir şey yüklenmez.',
  'Before': 'Önce',
  'After': 'Sonra',
  'The SVG before optimizing': 'Optimizasyondan önceki SVG',
  'The SVG after optimizing': 'Optimizasyondan sonraki SVG',
  'Compare the two pictures before you use the result: rounding more decimals makes files smaller but can shift fine details.': 'Sonucu kullanmadan önce iki görseli karşılaştırın: daha az ondalığa yuvarlamak dosyaları küçültür ancak ince ayrıntıları kaydırabilir.',
  'Paste or choose an SVG to optimize it.': 'Optimize etmek için bir SVG yapıştırın veya seçin.',
  'This SVG is too large for this page (limit 2 MB).': 'Bu SVG bu sayfa için çok büyük (sınır 2 MB).',
  'SVG files that define their own entities are not supported.': 'Kendi varlıklarını (entity) tanımlayan SVG dosyaları desteklenmez.',
  'This is not a valid SVG. Check that it starts with <svg> and every tag is closed.': 'Bu geçerli bir SVG değil. <svg> ile başladığını ve her etiketin kapatıldığını kontrol edin.',
  'Could not optimize this SVG.': 'Bu SVG optimize edilemedi.',
  'This file could not be read.': 'Bu dosya okunamadı.',
};
