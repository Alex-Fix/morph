type Dict = Readonly<Record<string, string>>;

/** qr page texts: English text -> translation. */
export const dict: Dict = {
  'Error correction': 'Corrección de errores',
  'Low (7%)': 'Baja (7 %)',
  'Medium (15%)': 'Media (15 %)',
  'Quartile (25%)': 'Cuartil (25 %)',
  'High (30%)': 'Alta (30 %)',
  'Content': 'Contenido',
  'Text or link': 'Texto o enlace',
  'Save SVG': 'Guardar SVG',
  'Save PNG': 'Guardar PNG',
  'QR code for the text you entered': 'Código QR del texto que has escrito',
  'Type or paste text or a link to make a QR code.': 'Escribe o pega un texto o un enlace para crear un código QR.',
  'Made on this device. The text is never uploaded. Higher error correction still scans when the code is dirty or damaged, but needs a bigger code.': 'Se crea en este dispositivo. El texto nunca se sube. Una corrección de errores mayor sigue escaneándose si el código está sucio o dañado, pero necesita un código más grande.',
  'Enter some text or a link.': 'Escribe un texto o un enlace.',
  'This is too long for a QR code.': 'Es demasiado largo para un código QR.',
  'This is too long for a QR code at this error correction level. Try a lower level.': 'Es demasiado largo para un código QR con este nivel de corrección de errores. Prueba con un nivel más bajo.',
  'Could not make a QR code.': 'No se pudo crear el código QR.',
  'QR code made for: {text}': 'Código QR creado para: {text}',
  'This address contains a user name or password.': 'Esta dirección contiene un nombre de usuario o una contraseña.',
};
