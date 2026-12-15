type Dict = Readonly<Record<string, string>>;

/** audio page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another file': 'Оберіть інший файл',
  'Choose an audio or video file': 'Оберіть аудіо- або відеофайл',
  'Start (optional)': 'Початок (необов’язково)',
  'End (optional)': 'Кінець (необов’язково)',
  'Use seconds (90) or minutes:seconds (1:30) to keep only part of the file. For a video, the sound is taken out.': 'Вкажіть секунди (90) або хвилини:секунди (1:30), щоб залишити лише частину файлу. Для відео витягується звук.',
  'Converting': 'Конвертація',
  'Loading the audio engine': 'Завантаження аудіодвигуна',
  'Converting…': 'Конвертація…',
  'Loading the audio engine…': 'Завантаження аудіодвигуна…',
  'Converted audio preview': 'Попередній перегляд конвертованого аудіо',
  'Download {name}': 'Завантажити {name}',
  'Choose or drop an audio or video file': 'Оберіть або перетягніть аудіо- чи відеофайл',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Ви офлайн, а рушій конвертації ще не збережено на цьому пристрої. Підключіться один раз і збережіть його на сторінці [Офлайн-режим].',
  'Convert to MP3, M4A, OGG, FLAC or WAV, trim it, or pull the sound out of a video. It all happens on this device and nothing is uploaded.': 'Конвертуйте в MP3, M4A, OGG, FLAC або WAV, обрізайте запис чи витягуйте звук із відео. Усе відбувається на цьому пристрої, і нічого не надсилається.',
  'FLAC (lossless)': 'FLAC (без втрат)',
  'WAV (uncompressed)': 'WAV (без стиснення)',
  'That time is too large.': 'Цей час завеликий.',
  'The end must be later than the start.': 'Кінець має бути пізніше за початок.',
  'Please choose an audio or video file.': 'Оберіть аудіо- або відеофайл.',
  'Check the times.': 'Перевірте час.',
  'Could not convert this file.': 'Не вдалося конвертувати цей файл.',
};
