type Dict = Readonly<Record<string, string>>;

/** video page texts: English text -> translation. */
export const dict: Dict = {
  'Choose another video': 'Выбрать другое видео',
  'Choose a video': 'Выбрать видео',
  'Converting…': 'Конвертация…',
  'Loading the video engine…': 'Загрузка видеодвижка…',
  'Converted video preview': 'Просмотр конвертированного видео',
  'Converted GIF preview': 'Просмотр конвертированного GIF',
  'Choose or drop a video': 'Выберите или перетащите видео',
  'You are offline and the conversion engine is not saved on this device yet. Connect once and use [Offline use] to save it.': 'Вы офлайн, а движок конвертации ещё не сохранён на этом устройстве. Подключитесь один раз и сохраните его на странице [Офлайн-режим].',
  'Converted to MP4, WebM or GIF on this device, never uploaded. Large files can take a while.': 'Конвертация в MP4, WebM или GIF выполняется на этом устройстве, ничего не загружается. Большие файлы могут обрабатываться долго.',
  'Please choose a video file.': 'Выберите видеофайл.',
  'Could not convert this video.': 'Не удалось конвертировать это видео.',
  'Could not load the video engine.': 'Не удалось загрузить видеодвижок.',
  'This video could not be converted.': 'Не удалось конвертировать это видео.',
  'This video could not be converted. It may be too large or use an unsupported codec.': 'Не удалось конвертировать это видео. Возможно, оно слишком большое или использует неподдерживаемый кодек.',
};
