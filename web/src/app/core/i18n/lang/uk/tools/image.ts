type Dict = Readonly<Record<string, string>>;

/** image page texts: English text -> translation. */
export const dict: Dict = {
  'Pasted image': 'Вставлене зображення',
  'Choose another image': 'Виберіть інше зображення',
  'Choose an image': 'Виберіть зображення',
  'Original image': 'Оригінальне зображення',
  'Converting…': 'Конвертація…',
  'Converted image': 'Конвертоване зображення',
  'Choose or drop an image': 'Виберіть або перетягніть зображення',
  'Choose or drop a PNG, JPEG or WebP image': 'Виберіть або перетягніть зображення PNG, JPEG чи WebP',
  'or paste an image (Ctrl+V on a computer). Everything is converted on this device and never uploaded.': 'або вставте зображення (Ctrl+V на комп’ютері). Усе конвертується на цьому пристрої й ніколи не завантажується.',
  'Only PNG, JPEG and WebP images are supported.': 'Підтримуються лише зображення PNG, JPEG і WebP.',
  'Could not convert this image.': 'Не вдалося конвертувати це зображення.',
  'This image could not be decoded.': 'Не вдалося декодувати це зображення.',
  'Canvas is not available in this browser.': 'Canvas недоступний у цьому браузері.',
};
