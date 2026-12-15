type Dict = Readonly<Record<string, string>>;

/** image page texts: English text -> translation. */
export const dict: Dict = {
  'Pasted image': 'Imagen pegada',
  'Choose another image': 'Elegir otra imagen',
  'Choose an image': 'Elegir una imagen',
  'Original image': 'Imagen original',
  'Converting…': 'Convirtiendo…',
  'Converted image': 'Imagen convertida',
  'Choose or drop an image': 'Elige o suelta una imagen',
  'Choose or drop a PNG, JPEG or WebP image': 'Elige o suelta una imagen PNG, JPEG o WebP',
  'or paste an image (Ctrl+V on a computer). Everything is converted on this device and never uploaded.': 'o pega una imagen (Ctrl+V en el ordenador). Todo se convierte en este dispositivo y nunca se sube.',
  'Only PNG, JPEG and WebP images are supported.': 'Solo se admiten imágenes PNG, JPEG y WebP.',
  'Could not convert this image.': 'No se pudo convertir esta imagen.',
  'This image could not be decoded.': 'No se pudo decodificar esta imagen.',
  'Canvas is not available in this browser.': 'Canvas no está disponible en este navegador.',
};
