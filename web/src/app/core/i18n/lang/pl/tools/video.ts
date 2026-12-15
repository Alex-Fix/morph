type Dict = Readonly<Record<string, string>>;

/** video page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another video': 'Wybierz inny film',
  'Choose a video': 'Wybierz film',
  'Converting…': 'Konwertowanie…',
  'Loading the video engine…': 'Wczytywanie silnika wideo…',
  'Converted video preview': 'Podgląd skonwertowanego filmu',
  'Converted GIF preview': 'Podgląd skonwertowanego GIF-a',
  'Choose or drop a video': 'Wybierz lub upuść film',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Jesteś offline, a silnik konwersji nie jest jeszcze zapisany na tym urządzeniu. Połącz się raz i zapisz go na stronie [Użycie offline].',
  'Converted to MP4, WebM or GIF on this device, never uploaded. Large files can take a while.': 'Konwersja do MP4, WebM lub GIF odbywa się na tym urządzeniu, nic nie jest przesyłane. Duże pliki mogą potrwać.',
  'Please choose a video file.': 'Wybierz plik wideo.',
  'Could not convert this video.': 'Nie udało się skonwertować tego filmu.',
  'Could not load the video engine.': 'Nie udało się wczytać silnika wideo.',
  'This video could not be converted.': 'Nie udało się skonwertować tego filmu.',
  'This video could not be converted. It may be too large or use an unsupported codec.': 'Nie udało się skonwertować tego filmu. Może być za duży lub używać nieobsługiwanego kodeka.',
};
