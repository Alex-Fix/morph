type Dict = Readonly<Record<string, string>>;

/** image page texts: English text -> translation. */
export const dict: Dict = {
  'Pasted image': 'Wklejony obraz',
  'Choose another image': 'Wybierz inny obraz',
  'Choose an image': 'Wybierz obraz',
  'Original image': 'Oryginalny obraz',
  'Converting…': 'Konwertowanie…',
  'Converted image': 'Skonwertowany obraz',
  'Choose or drop an image': 'Wybierz lub upuść obraz',
  'Choose or drop a PNG, JPEG or WebP image': 'Wybierz lub upuść obraz PNG, JPEG albo WebP',
  'or paste an image (Ctrl+V on a computer). Everything is converted on this device and never uploaded.': 'lub wklej obraz (Ctrl+V na komputerze). Wszystko jest konwertowane na tym urządzeniu i nigdy nie jest wysyłane.',
  'Only PNG, JPEG and WebP images are supported.': 'Obsługiwane są tylko obrazy PNG, JPEG i WebP.',
  'Could not convert this image.': 'Nie udało się skonwertować tego obrazu.',
  'This image could not be decoded.': 'Nie udało się zdekodować tego obrazu.',
  'Canvas is not available in this browser.': 'Canvas nie jest dostępny w tej przeglądarce.',
};
