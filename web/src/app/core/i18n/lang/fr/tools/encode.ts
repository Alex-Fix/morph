type Dict = Readonly<Record<string, string>>;

/** encode page texts: English text -> translation. */
export const dict: Dict = {
  'Encode': 'Encoder',
  'Decode': 'Décoder',
  'Input text': 'Texte d’entrée',
  'Use as input': 'Utiliser comme entrée',
  'Something went wrong.': 'Une erreur s’est produite.',
  'Converted on this device. URL uses component encoding (spaces become %20), and decoding turns + into a space; HTML handles the five special characters and common named and numeric entities; Hex works on UTF-8 bytes.': 'La conversion se fait sur cet appareil. URL utilise l’encodage par composant (les espaces deviennent %20) et le décodage transforme + en espace ; HTML gère les cinq caractères spéciaux ainsi que les entités nommées et numériques courantes ; Hex fonctionne sur des octets UTF-8.',
  'This text has a broken emoji or symbol (half of a surrogate pair), which cannot be URL encoded.': 'Ce texte contient un emoji ou un symbole corrompu (la moitié d’une paire de substitution) qui ne peut pas être encodé en URL.',
  'This is not valid URL encoding (a % sign is not followed by two hex digits, or the bytes are not UTF-8).': 'Ce n’est pas un encodage URL valide (un signe % n’est pas suivi de deux chiffres hexadécimaux, ou les octets ne sont pas en UTF-8).',
  'Hex text needs pairs of digits 0-9 and a-f, for example "48 65 6c 6c 6f".': 'Le texte hexadécimal requiert des paires de chiffres 0-9 et a-f, par exemple "48 65 6c 6c 6f".',
  'These bytes are not valid UTF-8 text.': 'Ces octets ne forment pas un texte UTF-8 valide.',
};
