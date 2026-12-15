type Dict = Readonly<Record<string, string>>;

/** encode page texts: English text -> translation. */
export const dict: Dict = {
  'Encode': 'Codificar',
  'Decode': 'Decodificar',
  'Input text': 'Texto de entrada',
  'Use as input': 'Usar como entrada',
  'Something went wrong.': 'Algo salió mal.',
  'Converted on this device. URL uses component encoding (spaces become %20), and decoding turns + into a space; HTML handles the five special characters and common named and numeric entities; Hex works on UTF-8 bytes.': 'La conversión se hace en este dispositivo. URL usa codificación por componentes (los espacios pasan a %20) y al decodificar + se convierte en un espacio; HTML gestiona los cinco caracteres especiales y las entidades con nombre y numéricas más comunes; Hex trabaja con bytes UTF-8.',
  'This text has a broken emoji or symbol (half of a surrogate pair), which cannot be URL encoded.': 'Este texto tiene un emoji o símbolo roto (media pareja subrogada) que no se puede codificar como URL.',
  'This is not valid URL encoding (a % sign is not followed by two hex digits, or the bytes are not UTF-8).': 'No es una codificación URL válida (un signo % no va seguido de dos dígitos hexadecimales, o los bytes no son UTF-8).',
  'Hex text needs pairs of digits 0-9 and a-f, for example "48 65 6c 6c 6f".': 'El texto hexadecimal necesita pares de dígitos 0-9 y a-f, por ejemplo "48 65 6c 6c 6f".',
  'These bytes are not valid UTF-8 text.': 'Estos bytes no son texto UTF-8 válido.',
};
