type Dict = Readonly<Record<string, string>>;

/** audio page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another file': 'Выберите другой файл',
  'Choose an audio or video file': 'Выберите аудио- или видеофайл',
  'Start (optional)': 'Начало (необязательно)',
  'End (optional)': 'Конец (необязательно)',
  'Use seconds (90) or minutes:seconds (1:30) to keep only part of the file. For a video, the sound is taken out.': 'Укажите секунды (90) или минуты:секунды (1:30), чтобы оставить только часть файла. Из видео извлекается звук.',
  'Converting': 'Конвертация',
  'Loading the audio engine': 'Загрузка аудиодвижка',
  'Converting…': 'Конвертация…',
  'Loading the audio engine…': 'Загрузка аудиодвижка…',
  'Converted audio preview': 'Предпросмотр конвертированного аудио',
  'Download {name}': 'Скачать {name}',
  'Choose or drop an audio or video file': 'Выберите или перетащите аудио- либо видеофайл',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Вы офлайн, а движок конвертации ещё не сохранён на этом устройстве. Подключитесь один раз и сохраните его на странице [Офлайн-режим].',
  'Convert to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video. It all happens on this device and nothing is uploaded.': 'Конвертируйте в MP3, M4A, OGG, FLAC или WAV, обрезайте запись или извлекайте звук из видео. Всё происходит на этом устройстве, ничего не загружается.',
  'FLAC (lossless)': 'FLAC (без потерь)',
  'WAV (uncompressed)': 'WAV (без сжатия)',
  'That time is too large.': 'Это время слишком большое.',
  'The end must be later than the start.': 'Конец должен быть позже начала.',
  'Please choose an audio or video file.': 'Выберите аудио- или видеофайл.',
  'Check the times.': 'Проверьте время.',
  'Could not convert this file.': 'Не удалось конвертировать этот файл.',
};
