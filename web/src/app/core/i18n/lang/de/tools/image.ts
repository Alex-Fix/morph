type Dict = Readonly<Record<string, string>>;

/** image page texts: English text -> translation. */
export const dict: Dict = {
  'Pasted image': 'Eingefügtes Bild',
  'Choose another image': 'Anderes Bild wählen',
  'Choose an image': 'Bild wählen',
  'Original image': 'Originalbild',
  'Converting…': 'Wird konvertiert…',
  'Converted image': 'Konvertiertes Bild',
  'Choose or drop an image': 'Bild wählen oder ablegen',
  'Choose or drop a PNG, JPEG or WebP image': 'PNG-, JPEG- oder WebP-Bild wählen oder ablegen',
  'or paste an image (Ctrl+V on a computer). Everything is converted on this device and never uploaded.': 'oder ein Bild einfügen (Strg+V am Computer). Alles wird auf diesem Gerät konvertiert und nie hochgeladen.',
  'Only PNG, JPEG and WebP images are supported.': 'Nur PNG-, JPEG- und WebP-Bilder werden unterstützt.',
  'Could not convert this image.': 'Dieses Bild konnte nicht konvertiert werden.',
  'This image could not be decoded.': 'Dieses Bild konnte nicht dekodiert werden.',
  'Canvas is not available in this browser.': 'Canvas ist in diesem Browser nicht verfügbar.',
};
