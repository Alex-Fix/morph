type Dict = Readonly<Record<string, string>>;

/** image page texts: English text -> translation. */
export const dict: Dict = {
  'Pasted image': 'Yapıştırılan görsel',
  'Choose another image': 'Başka bir görsel seçin',
  'Choose an image': 'Bir görsel seçin',
  'Original image': 'Özgün görsel',
  'Converting…': 'Dönüştürülüyor…',
  'Converted image': 'Dönüştürülen görsel',
  'Choose or drop an image': 'Bir görsel seçin veya bırakın',
  'Choose or drop a PNG, JPEG or WebP image': 'PNG, JPEG veya WebP görseli seçin ya da bırakın',
  'or paste an image (Ctrl+V on a computer). Everything is converted on this device and never uploaded.': 'veya bir görsel yapıştırın (bilgisayarda Ctrl+V). Her şey bu cihazda dönüştürülür ve asla yüklenmez.',
  'Only PNG, JPEG and WebP images are supported.': 'Yalnızca PNG, JPEG ve WebP görselleri desteklenir.',
  'Could not convert this image.': 'Bu görsel dönüştürülemedi.',
  'This image could not be decoded.': 'Bu görselin kodu çözülemedi.',
  'Canvas is not available in this browser.': 'Canvas bu tarayıcıda kullanılamıyor.',
};
