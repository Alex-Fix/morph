type Dict = Readonly<Record<string, string>>;

/** image page texts: English text -> translation. */
export const dict: Dict = {
  'Pasted image': 'Image collée',
  'Choose another image': 'Choisissez une autre image',
  'Choose an image': 'Choisissez une image',
  'Original image': 'Image d’origine',
  'Converting…': 'Conversion…',
  'Converted image': 'Image convertie',
  'Choose or drop an image': 'Choisissez ou déposez une image',
  'Choose or drop a PNG, JPEG or WebP image': 'Choisissez ou déposez une image PNG, JPEG ou WebP',
  'or paste an image (Ctrl+V on a computer). Everything is converted on this device and never uploaded.': 'ou collez une image (Ctrl+V sur ordinateur). Tout est converti sur cet appareil et n’est jamais envoyé.',
  'Only PNG, JPEG and WebP images are supported.': 'Seules les images PNG, JPEG et WebP sont prises en charge.',
  'Could not convert this image.': 'Impossible de convertir cette image.',
  'This image could not be decoded.': 'Impossible de décoder cette image.',
  'Canvas is not available in this browser.': 'Canvas n’est pas disponible dans ce navigateur.',
};
