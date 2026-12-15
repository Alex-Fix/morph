type Dict = Readonly<Record<string, string>>;

/** audio page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another file': 'Wybierz inny plik',
  'Choose an audio or video file': 'Wybierz plik audio lub wideo',
  'Start (optional)': 'Początek (opcjonalnie)',
  'End (optional)': 'Koniec (opcjonalnie)',
  'Use seconds (90) or minutes:seconds (1:30) to keep only part of the file. For a video, the sound is taken out.': 'Podaj sekundy (90) lub minuty:sekundy (1:30), aby zachować tylko część pliku. W przypadku wideo wyodrębniany jest dźwięk.',
  'Converting': 'Konwertowanie',
  'Loading the audio engine': 'Ładowanie silnika audio',
  'Converting…': 'Konwertowanie…',
  'Loading the audio engine…': 'Ładowanie silnika audio…',
  'Converted audio preview': 'Podgląd przekonwertowanego dźwięku',
  'Download {name}': 'Pobierz {name}',
  'Choose or drop an audio or video file': 'Wybierz lub upuść plik audio lub wideo',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Jesteś offline, a silnik konwersji nie jest jeszcze zapisany na tym urządzeniu. Połącz się raz i zapisz go na stronie [Użycie offline].',
  'Convert to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video. It all happens on this device and nothing is uploaded.': 'Konwertuj do MP3, M4A, OGG, FLAC lub WAV, przytnij nagranie albo wyodrębnij dźwięk z wideo. Wszystko dzieje się na tym urządzeniu i nic nie jest wysyłane.',
  'FLAC (lossless)': 'FLAC (bezstratny)',
  'WAV (uncompressed)': 'WAV (nieskompresowany)',
  'That time is too large.': 'Ten czas jest za duży.',
  'The end must be later than the start.': 'Koniec musi być później niż początek.',
  'Please choose an audio or video file.': 'Wybierz plik audio lub wideo.',
  'Check the times.': 'Sprawdź czasy.',
  'Could not convert this file.': 'Nie udało się przekonwertować tego pliku.',
};
