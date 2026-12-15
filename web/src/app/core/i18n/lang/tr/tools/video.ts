type Dict = Readonly<Record<string, string>>;

/** video page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another video': 'Başka bir video seçin',
  'Choose a video': 'Video seçin',
  'Converting…': 'Dönüştürülüyor…',
  'Loading the video engine…': 'Video motoru yükleniyor…',
  'Converted video preview': 'Dönüştürülen videonun önizlemesi',
  'Converted GIF preview': 'Dönüştürülen GIF’in önizlemesi',
  'Choose or drop a video': 'Bir video seçin veya bırakın',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Çevrimdışısınız ve dönüştürme motoru bu cihaza henüz kaydedilmedi. Bir kez bağlanın ve [Çevrimdışı kullanım] sayfasından kaydedin.',
  'Converted to MP4, WebM or GIF on this device, never uploaded. Large files can take a while.': 'MP4, WebM veya GIF’e dönüştürme bu cihazda yapılır, hiçbir şey yüklenmez. Büyük dosyalar biraz zaman alabilir.',
  'Please choose a video file.': 'Lütfen bir video dosyası seçin.',
  'Could not convert this video.': 'Bu video dönüştürülemedi.',
  'Could not load the video engine.': 'Video motoru yüklenemedi.',
  'This video could not be converted.': 'Bu video dönüştürülemedi.',
  'This video could not be converted. It may be too large or use an unsupported codec.': 'Bu video dönüştürülemedi. Çok büyük olabilir veya desteklenmeyen bir codec kullanıyor olabilir.',
};
