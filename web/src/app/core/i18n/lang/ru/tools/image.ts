type Dict = Readonly<Record<string, string>>;

/** image page texts: English text -> translation. */
export const dict: Dict = {
  'Pasted image': 'Вставленное изображение',
  'Choose another image': 'Выбрать другое изображение',
  'Choose an image': 'Выбрать изображение',
  'Original image': 'Исходное изображение',
  'Converting…': 'Конвертация…',
  'Converted image': 'Конвертированное изображение',
  'Choose or drop an image': 'Выберите или перетащите изображение',
  'Choose or drop a PNG, JPEG or WebP image': 'Выберите или перетащите изображение PNG, JPEG или WebP',
  'or paste an image (Ctrl+V on a computer). Everything is converted on this device and never uploaded.': 'или вставьте изображение (Ctrl+V на компьютере). Всё конвертируется на этом устройстве и никогда не загружается.',
  'Only PNG, JPEG and WebP images are supported.': 'Поддерживаются только изображения PNG, JPEG и WebP.',
  'Could not convert this image.': 'Не удалось конвертировать это изображение.',
  'This image could not be decoded.': 'Не удалось декодировать это изображение.',
  'Canvas is not available in this browser.': 'Canvas недоступен в этом браузере.',
};
