type Dict = Readonly<Record<string, string>>;

/** audio page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another file': 'Başka bir dosya seçin',
  'Choose an audio or video file': 'Bir ses veya video dosyası seçin',
  'Start (optional)': 'Başlangıç (isteğe bağlı)',
  'End (optional)': 'Bitiş (isteğe bağlı)',
  'Use seconds (90) or minutes:seconds (1:30) to keep only part of the file. For a video, the sound is taken out.': 'Dosyanın yalnızca bir bölümünü tutmak için saniye (90) veya dakika:saniye (1:30) kullanın. Videodan ses ayıklanır.',
  'Converting': 'Dönüştürülüyor',
  'Loading the audio engine': 'Ses motoru yükleniyor',
  'Converting…': 'Dönüştürülüyor…',
  'Loading the audio engine…': 'Ses motoru yükleniyor…',
  'Converted audio preview': 'Dönüştürülen sesin önizlemesi',
  'Download {name}': '{name} indir',
  'Choose or drop an audio or video file': 'Bir ses veya video dosyası seçin ya da bırakın',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Çevrimdışısınız ve dönüştürme motoru bu cihaza henüz kaydedilmedi. Bir kez bağlanın ve [Çevrimdışı kullanım] sayfasından kaydedin.',
  'Convert to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video. It all happens on this device and nothing is uploaded.': 'MP3, M4A, OGG, FLAC veya WAV’a dönüştürün, kırpın ya da videodaki sesi ayıklayın. Her şey bu cihazda olur, hiçbir şey yüklenmez.',
  'FLAC (lossless)': 'FLAC (kayıpsız)',
  'WAV (uncompressed)': 'WAV (sıkıştırılmamış)',
  'That time is too large.': 'Bu süre çok büyük.',
  'The end must be later than the start.': 'Bitiş, başlangıçtan sonra olmalı.',
  'Please choose an audio or video file.': 'Lütfen bir ses veya video dosyası seçin.',
  'Check the times.': 'Süreleri kontrol edin.',
  'Could not convert this file.': 'Bu dosya dönüştürülemedi.',
};
