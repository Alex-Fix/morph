type Dict = Readonly<Record<string, string>>;

/** qr page texts: English text -> translation. */
export const dict: Dict = {
  'Error correction': 'Hata düzeltme',
  'Low (7%)': 'Düşük (%7)',
  'Medium (15%)': 'Orta (%15)',
  'Quartile (25%)': 'Çeyrek (%25)',
  'High (30%)': 'Yüksek (%30)',
  'Content': 'İçerik',
  'Text or link': 'Metin veya bağlantı',
  'Save SVG': 'SVG olarak kaydet',
  'Save PNG': 'PNG olarak kaydet',
  'QR code for the text you entered': 'Girdiğiniz metnin QR kodu',
  'Type or paste text or a link to make a QR code.': 'QR kodu oluşturmak için bir metin veya bağlantı yazın ya da yapıştırın.',
  'Made on this device. The text is never uploaded. Higher error correction still scans when the code is dirty or damaged, but needs a bigger code.': 'Bu cihazda oluşturulur. Metin hiçbir zaman yüklenmez. Daha yüksek hata düzeltme, kod kirli veya hasarlıyken de taranır, ancak daha büyük bir kod gerektirir.',
  'Enter some text or a link.': 'Bir metin veya bağlantı girin.',
  'This is too long for a QR code.': 'Bu, bir QR kodu için çok uzun.',
  'This is too long for a QR code at this error correction level. Try a lower level.': 'Bu, bu hata düzeltme düzeyinde bir QR kodu için çok uzun. Daha düşük bir düzey deneyin.',
  'Could not make a QR code.': 'QR kodu oluşturulamadı.',
  'QR code made for: {text}': 'QR kodu şunun için oluşturuldu: {text}',
  'This address contains a user name or password.': 'Bu adres bir kullanıcı adı veya parola içeriyor.',
};
