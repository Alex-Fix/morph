type Dict = Readonly<Record<string, string>>;

/** encode page texts: English text -> translation. */
export const dict: Dict = {
  'Encode': 'Codificar',
  'Decode': 'Decodificar',
  'Input text': 'Texto de entrada',
  'Use as input': 'Usar como entrada',
  'Something went wrong.': 'Algo deu errado.',
  'Converted on this device. URL uses component encoding (spaces become %20), and decoding turns + into a space; HTML handles the five special characters and common named and numeric entities; Hex works on UTF-8 bytes.': 'A conversão é feita neste dispositivo. URL usa codificação por componente (espaços viram %20) e a decodificação transforma + em espaço; HTML trata os cinco caracteres especiais e as entidades nomeadas e numéricas mais comuns; Hex funciona com bytes UTF-8.',
  'This text has a broken emoji or symbol (half of a surrogate pair), which cannot be URL encoded.': 'Este texto tem um emoji ou símbolo corrompido (metade de um par substituto) que não pode ser codificado como URL.',
  'This is not valid URL encoding (a % sign is not followed by two hex digits, or the bytes are not UTF-8).': 'Esta não é uma codificação de URL válida (um sinal % não é seguido por dois dígitos hexadecimais, ou os bytes não são UTF-8).',
  'Hex text needs pairs of digits 0-9 and a-f, for example "48 65 6c 6c 6f".': 'O texto hexadecimal precisa de pares de dígitos 0-9 e a-f, por exemplo "48 65 6c 6c 6f".',
  'These bytes are not valid UTF-8 text.': 'Esses bytes não são um texto UTF-8 válido.',
};
