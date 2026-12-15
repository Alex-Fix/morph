type Dict = Readonly<Record<string, string>>;

/** image page texts: English text -> translation. */
export const dict: Dict = {
  'Pasted image': 'Immagine incollata',
  'Choose another image': 'Scegli un’altra immagine',
  'Choose an image': 'Scegli un’immagine',
  'Original image': 'Immagine originale',
  'Converting…': 'Conversione…',
  'Converted image': 'Immagine convertita',
  'Choose or drop an image': 'Scegli o trascina un’immagine',
  'Choose or drop a PNG, JPEG or WebP image': 'Scegli o trascina un’immagine PNG, JPEG o WebP',
  'or paste an image (Ctrl+V on a computer). Everything is converted on this device and never uploaded.': 'oppure incolla un’immagine (Ctrl+V sul computer). Tutto viene convertito su questo dispositivo e non viene mai caricato.',
  'Only PNG, JPEG and WebP images are supported.': 'Sono supportate solo immagini PNG, JPEG e WebP.',
  'Could not convert this image.': 'Impossibile convertire questa immagine.',
  'This image could not be decoded.': 'Impossibile decodificare questa immagine.',
  'Canvas is not available in this browser.': 'Canvas non è disponibile in questo browser.',
};
